<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Auth;

use KitaPlus\Auth\AuthService;
use KitaPlus\Auth\TokenService;
use KitaPlus\Http\Middleware\AuthMiddleware;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Cookies;
use KitaPlus\Infrastructure\Database\Database;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class AuthController extends Controller
{
    public function __construct(
        private readonly AuthService $auth,
        private readonly Cookies $cookies,
        private readonly Database $db,
    ) {}

    public function login(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['email' => 'required|string|max:191', 'password' => 'required|string|max:200']);
        $session = $this->auth->login(
            (string) $data['email'],
            (string) $data['password'],
            $request->getHeaderLine('User-Agent'),
            AuthMiddleware::clientIp($request),
        );

        return $this->cookies->withSession(
            $this->json($response, ['data' => $session['user']->toArray(), 'csrf_token' => $session['csrf']]),
            $session['access'],
            $session['refresh'],
            $session['csrf'],
            TokenService::ACCESS_TTL,
            TokenService::REFRESH_TTL,
        );
    }

    public function refresh(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $token = (string) ($request->getCookieParams()['kp_rt'] ?? '');
        if ($token === '') {
            throw ApiException::unauthorized();
        }
        try {
            $session = $this->auth->refresh($token, $request->getHeaderLine('User-Agent'));
        } catch (ApiException $e) {
            // Clear stale cookies so the browser stops retrying.
            return $this->cookies->cleared(\KitaPlus\Http\Support\Json::problem($response, $e, $request->getUri()->getPath(), (string) $request->getAttribute('request_id')));
        }

        return $this->cookies->withSession(
            $this->json($response, ['data' => $session['user']->toArray(), 'csrf_token' => $session['csrf']]),
            $session['access'],
            $session['refresh'],
            $session['csrf'],
            TokenService::ACCESS_TTL,
            TokenService::REFRESH_TTL,
        );
    }

    public function logout(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->auth->logout($this->user($request)->sessionFamily);

        return $this->cookies->cleared($response->withStatus(204));
    }

    public function me(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $facilities = $this->db->all(
            'SELECT id, name, short_name, city FROM facilities WHERE carrier_id = ? ORDER BY id',
            [$user->carrierId],
        );
        $visible = $user->isStaff() ? $user->facilitiesFor('facilities.read') : [];
        $facilities = array_values(array_filter($facilities, static fn(array $f): bool => in_array((int) $f['id'], $visible, true)));

        return $this->ok($response, $user->toArray() + ['facilities' => $facilities]);
    }

    public function changePassword(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'current_password' => 'required|string|max:200',
            'new_password' => 'required|string|min:12|max:200',
        ]);
        $this->auth->changePassword($this->user($request), (string) $data['current_password'], (string) $data['new_password']);

        return $this->noContent($response);
    }

    public function locale(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['locale' => 'required|in:de,en']);
        $user = $this->user($request);
        if (!$user->isDemo) {
            $this->db->update('users', ['locale' => $data['locale']], ['id' => $user->id]);
        }

        return $this->ok($response, ['locale' => $data['locale']]);
    }
}
