<?php

declare(strict_types=1);

namespace KitaPlus\Console;

/**
 * Generates the OpenAPI 3.1 document from the route table and the
 * validation rules declared in each controller action, so the spec cannot
 * drift from the code. The frontend generates its types from this file.
 */
final class OpenApiGenerator
{
    private const PREFIX = ['app' => '', 'v1' => '/api/v1', 'p' => '/api/v1/public', 'a' => '/api/v1'];

    public function __construct(private readonly string $routesFile) {}

    public function generate(): string
    {
        $source = (string) file_get_contents($this->routesFile);
        preg_match_all('/^use (KitaPlus\\\\Modules\\\\[\w\\\\]+) as (\w+);/m', $source, $uses, PREG_SET_ORDER);
        $aliases = [];
        foreach ($uses as $u) {
            $aliases[$u[2]] = $u[1];
        }
        preg_match_all("/\\\$(app|v1|p|a)->(get|post|put|patch|delete)\\('([^']+)', \\[(\\w+)::class, '(\\w+)'\\]\\)(->add\\(\\\$idem\\))?/", $source, $routes, PREG_SET_ORDER);

        $paths = [];
        foreach ($routes as [$all, $scope, $method, $path, $alias, $action]) {
            $class = $aliases[$alias] ?? null;
            $full = self::PREFIX[$scope] . $path;
            $tag = $class === null ? 'System' : preg_replace('/Controller$/', '', substr((string) strrchr($class, '\\'), 1));
            $operation = [
                'operationId' => lcfirst((string) $tag) . ucfirst($action),
                'tags' => [$tag],
                'responses' => self::responses($method),
            ];
            preg_match_all('/\{(\w+)\}/', $path, $params);
            foreach ($params[1] as $name) {
                $operation['parameters'][] = ['name' => $name, 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']];
            }
            if ($scope === 'a') {
                $operation['security'] = [['cookieAuth' => []], ['bearerAuth' => []]];
                if ($method !== 'get') {
                    $operation['parameters'][] = ['name' => 'X-CSRF-Token', 'in' => 'header', 'required' => false, 'description' => 'Required for cookie sessions', 'schema' => ['type' => 'string']];
                }
            }
            if (str_contains($all, '$idem')) {
                $operation['parameters'][] = ['name' => 'Idempotency-Key', 'in' => 'header', 'required' => true, 'schema' => ['type' => 'string', 'minLength' => 8]];
            }
            $schema = $class === null ? null : $this->requestSchema($class, $action);
            if ($schema !== null && in_array($method, ['post', 'put', 'patch'], true)) {
                $operation['requestBody'] = ['required' => true, 'content' => ['application/json' => ['schema' => $schema]]];
            }
            $paths[$full][$method] = $operation;
        }
        ksort($paths);

        $doc = [
            'openapi' => '3.1.0',
            'info' => [
                'title' => 'KitaPlus API',
                'version' => '1.0.0',
                'description' => 'REST API for Kita management. Errors use RFC 9457 problem details. All data in the demo is fictitious.',
            ],
            'servers' => [['url' => '/']],
            'paths' => $paths,
            'components' => [
                'securitySchemes' => [
                    'cookieAuth' => ['type' => 'apiKey', 'in' => 'cookie', 'name' => 'kp_at'],
                    'bearerAuth' => ['type' => 'http', 'scheme' => 'bearer'],
                ],
                'schemas' => [
                    'Problem' => [
                        'type' => 'object',
                        'required' => ['type', 'title', 'status'],
                        'properties' => [
                            'type' => ['type' => 'string'],
                            'title' => ['type' => 'string'],
                            'status' => ['type' => 'integer'],
                            'detail' => ['type' => 'string'],
                            'instance' => ['type' => 'string'],
                            'request_id' => ['type' => 'string'],
                            'errors' => ['type' => 'object', 'additionalProperties' => ['type' => 'array', 'items' => ['type' => 'string']]],
                        ],
                    ],
                    'PageMeta' => [
                        'type' => 'object',
                        'properties' => ['total' => ['type' => 'integer'], 'page' => ['type' => 'integer'], 'per_page' => ['type' => 'integer'], 'pages' => ['type' => 'integer']],
                    ],
                ],
            ],
        ];

        return (string) json_encode($doc, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
    }

    /** @return array<string, mixed>|null */
    private function requestSchema(string $class, string $action): ?array
    {
        if (!method_exists($class, $action)) {
            return null;
        }
        $ref = new \ReflectionMethod($class, $action);
        $lines = file((string) $ref->getFileName()) ?: [];
        $body = implode('', array_slice($lines, $ref->getStartLine() - 1, $ref->getEndLine() - $ref->getStartLine() + 1));
        if (preg_match('/validate\(\$request, \[(.*?)\]\);/s', $body, $m) !== 1) {
            return null;
        }
        preg_match_all("/'(\\w+)' => '([^']*)'/", $m[1], $pairs, PREG_SET_ORDER);
        $schema = ['type' => 'object', 'properties' => [], 'additionalProperties' => false];
        $required = [];
        foreach ($pairs as [, $field, $rules]) {
            $rules = explode('|', $rules);
            $prop = ['type' => 'string'];
            foreach ($rules as $rule) {
                [$name, $arg] = array_pad(explode(':', $rule, 2), 2, null);
                match ($name) {
                    'int' => $prop['type'] = 'integer',
                    'bool' => $prop['type'] = 'boolean',
                    'list' => $prop = ['type' => 'array', 'items' => []],
                    'date' => $prop['format'] = 'date',
                    'email' => $prop['format'] = 'email',
                    'time' => $prop['pattern'] = '^\\d{2}:\\d{2}$',
                    'in' => $prop['enum'] = explode(',', (string) $arg),
                    'max' => $prop[$prop['type'] === 'string' ? 'maxLength' : ($prop['type'] === 'array' ? 'maxItems' : 'maximum')] = (int) $arg,
                    'min' => $prop[$prop['type'] === 'string' ? 'minLength' : 'minimum'] = (int) $arg,
                    'required' => $required[] = $field,
                    'nullable' => $prop['nullable'] = true,
                    default => null,
                };
            }
            if (isset($prop['nullable'])) {
                unset($prop['nullable']);
                $prop['type'] = [$prop['type'], 'null'];
            }
            $schema['properties'][$field] = $prop;
        }
        if ($required !== []) {
            $schema['required'] = $required;
        }

        return $schema;
    }

    /** @return array<int|string, mixed> */
    private static function responses(string $method): array
    {
        $problem = ['content' => ['application/problem+json' => ['schema' => ['$ref' => '#/components/schemas/Problem']]]];
        $ok = $method === 'post' ? '201' : ($method === 'delete' ? '204' : '200');

        return [
            $ok => ['description' => 'Success'],
            '401' => ['description' => 'Not authenticated'] + $problem,
            '403' => ['description' => 'Forbidden (role, record ownership or demo read-only)'] + $problem,
            '422' => ['description' => 'Validation or business rule failed'] + $problem,
        ];
    }
}
