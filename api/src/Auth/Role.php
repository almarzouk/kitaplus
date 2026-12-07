<?php

declare(strict_types=1);

namespace KitaPlus\Auth;

/**
 * Roles and the permissions they grant. Permissions are coarse; record
 * ownership (own facility, own group, own child) is checked separately in
 * AccessPolicy so a role alone never grants access to a foreign record.
 */
final class Role
{
    public const TRAEGER = 'traeger';
    public const LEITUNG = 'leitung';
    public const ERZIEHER = 'erzieher';
    public const VERWALTUNG = 'verwaltung';
    public const ELTERN = 'eltern';
    /** Platform operator: manages carriers and accounts, never sees child data. */
    public const PLATTFORM = 'plattform';

    public const ALL = [self::TRAEGER, self::LEITUNG, self::ERZIEHER, self::VERWALTUNG, self::ELTERN, self::PLATTFORM];

    /** Roles a carrier may assign to its own users (never the platform role). */
    public const CARRIER_ROLES = [self::TRAEGER, self::LEITUNG, self::ERZIEHER, self::VERWALTUNG, self::ELTERN];

    public const NAMES = [
        self::TRAEGER => ['de' => 'Träger', 'en' => 'Provider'],
        self::LEITUNG => ['de' => 'Kita-Leitung', 'en' => 'Kita manager'],
        self::ERZIEHER => ['de' => 'Erzieher/in', 'en' => 'Educator'],
        self::VERWALTUNG => ['de' => 'Verwaltung', 'en' => 'Administration'],
        self::ELTERN => ['de' => 'Eltern', 'en' => 'Parents'],
        self::PLATTFORM => ['de' => 'Plattform-Admin', 'en' => 'Platform admin'],
    ];

    /** @var array<string, list<string>> */
    private const PERMISSIONS = [
        self::TRAEGER => [
            'facilities.read', 'facilities.write', 'users.manage', 'reports.read', 'audit.read',
            'children.read', 'contracts.read', 'groups.read', 'attendance.read', 'staff.read',
            'ratio.read', 'fees.read', 'waitlist.read', 'meals.read', 'events.read',
            'announcements.read', 'consents.read', 'dsgvo.manage', 'settings.write',
        ],
        self::LEITUNG => [
            'facilities.read', 'reports.read', 'audit.read', 'children.read', 'children.write',
            'health.read', 'health.full', 'contracts.read', 'contracts.write', 'groups.read', 'groups.write',
            'attendance.read', 'attendance.write', 'staff.read', 'staff.write', 'ratio.read',
            'waitlist.read', 'waitlist.write', 'meals.read', 'meals.write', 'messages.use',
            'announcements.read', 'announcements.write', 'consents.read', 'consents.write',
            'events.read', 'events.write', 'development.read', 'development.write', 'dsgvo.manage',
        ],
        self::ERZIEHER => [
            'facilities.read', 'children.read', 'health.read', 'groups.read', 'attendance.read',
            'attendance.write', 'shifts.own', 'messages.use', 'announcements.read', 'announcements.write',
            'consents.read', 'events.read', 'development.read', 'development.write', 'meals.read',
        ],
        self::VERWALTUNG => [
            'facilities.read', 'reports.read', 'children.read', 'contracts.read', 'contracts.write',
            'fees.read', 'fees.write', 'meals.read', 'groups.read',
        ],
        self::ELTERN => [
            'parent.portal', 'messages.use', 'events.read',
        ],
        self::PLATTFORM => [
            'platform.manage',
        ],
    ];

    /** @return list<string> */
    public static function permissions(string $role): array
    {
        return self::PERMISSIONS[$role] ?? [];
    }

    public static function grants(string $role, string $permission): bool
    {
        return in_array($permission, self::permissions($role), true);
    }
}
