<?php

declare(strict_types=1);

use KitaPlus\Http\Middleware\AuthMiddleware;
use KitaPlus\Http\Middleware\IdempotencyMiddleware;
use KitaPlus\Http\Middleware\RateLimitMiddleware;
use KitaPlus\Modules\Attendance\AttendanceController as Att;
use KitaPlus\Modules\Auth\AuthController as Auth;
use KitaPlus\Modules\Carrier\ReportController as Rep;
use KitaPlus\Modules\Children\ChildController as Child;
use KitaPlus\Modules\Children\GuardianController as Guard;
use KitaPlus\Modules\Communication\CommunicationController as Com;
use KitaPlus\Modules\Consents\ConsentController as Con;
use KitaPlus\Modules\Contracts\ContractController as Ctr;
use KitaPlus\Modules\Development\DevelopmentController as Dev;
use KitaPlus\Modules\Events\EventController as Ev;
use KitaPlus\Modules\Facilities\FacilityController as Fac;
use KitaPlus\Modules\Facilities\UserController as Usr;
use KitaPlus\Modules\Fees\FeeController as Fee;
use KitaPlus\Modules\Groups\GroupController as Grp;
use KitaPlus\Modules\Meals\MealController as Meal;
use KitaPlus\Modules\Parent\ParentController as Par;
use KitaPlus\Modules\Platform\PlatformController as Plat;
use KitaPlus\Modules\Privacy\PrivacyController as Priv;
use KitaPlus\Modules\Staff\StaffController as Stf;
use KitaPlus\Modules\System\HealthController as Sys;
use KitaPlus\Modules\Waitlist\WaitlistController as Wl;
use KitaPlus\Support\RateLimiter;
use Psr\Container\ContainerInterface;
use Slim\App;
use Slim\Routing\RouteCollectorProxy as G;

/**
 * Route table. Every route under /api/v1 except the public group requires
 * authentication; record-level permissions are enforced in the services.
 */
return static function (App $app, ContainerInterface $c): void {
    $limiter = $c->get(RateLimiter::class);
    $loginLimit = new RateLimitMiddleware($limiter, 'login', 10, 900);
    $publicLimit = new RateLimitMiddleware($limiter, 'public', 30, 3600);
    $idem = $c->get(IdempotencyMiddleware::class);

    $app->get('/api/health', [Sys::class, 'health']);

    $app->group('/api/v1', function (G $v1) use ($loginLimit, $publicLimit, $idem): void {
        $v1->get('/health', [Sys::class, 'health']);

        // ---- public: login, refresh, pre-registration -----------------
        $v1->post('/auth/login', [Auth::class, 'login'])->add($loginLimit);
        $v1->post('/auth/refresh', [Auth::class, 'refresh'])->add($loginLimit);
        $v1->group('/public', function (G $p): void {
            $p->get('/facilities', [Wl::class, 'publicFacilities']);
            $p->post('/pre-registrations', [Wl::class, 'register']);
            $p->post('/pre-registrations/status', [Wl::class, 'publicStatus']);
            $p->post('/place-offers/accept', [Wl::class, 'publicAccept']);
            $p->post('/place-offers/decline', [Wl::class, 'publicDecline']);
        })->add($publicLimit);

        // ---- authenticated --------------------------------------------
        $v1->group('', function (G $a) use ($idem): void {
            $a->post('/auth/logout', [Auth::class, 'logout']);
            $a->get('/auth/me', [Auth::class, 'me']);
            $a->post('/auth/password', [Auth::class, 'changePassword']);
            $a->post('/auth/locale', [Auth::class, 'locale']);

            $a->get('/facilities', [Fac::class, 'index']);
            $a->post('/facilities', [Fac::class, 'store']);
            $a->get('/facilities/{id}', [Fac::class, 'show']);
            $a->patch('/facilities/{id}', [Fac::class, 'update']);
            $a->get('/roles', [Usr::class, 'roles']);
            $a->get('/users', [Usr::class, 'index']);
            $a->post('/users', [Usr::class, 'store']);
            $a->patch('/users/{id}', [Usr::class, 'update']);
            $a->post('/users/{id}/deactivate', [Usr::class, 'deactivate']);

            // platform administration (super admin)
            $a->get('/platform/overview', [Plat::class, 'overview']);
            $a->get('/platform/carriers', [Plat::class, 'carriers']);
            $a->post('/platform/carriers', [Plat::class, 'createCarrier']);
            $a->post('/platform/carriers/{id}/active', [Plat::class, 'setCarrierActive']);
            $a->get('/platform/users', [Plat::class, 'users']);
            $a->post('/platform/users/{id}/active', [Plat::class, 'setUserActive']);
            $a->get('/platform/audit', [Plat::class, 'audit']);

            // children & families
            $a->get('/children', [Child::class, 'index']);
            $a->post('/children', [Child::class, 'store']);
            $a->get('/children/{id}', [Child::class, 'show']);
            $a->patch('/children/{id}', [Child::class, 'update']);
            $a->post('/children/{id}/archive', [Child::class, 'archive']);
            $a->post('/children/{id}/group', [Child::class, 'assignGroup']);
            $a->get('/children/{id}/guardians', [Child::class, 'guardians']);
            $a->post('/children/{id}/guardians', [Child::class, 'addGuardian']);
            $a->delete('/children/{id}/guardians/{guardianId}', [Child::class, 'removeGuardian']);
            $a->get('/children/{id}/pickup-persons', [Child::class, 'pickupPersons']);
            $a->post('/children/{id}/pickup-persons', [Child::class, 'addPickupPerson']);
            $a->delete('/pickup-persons/{id}', [Child::class, 'removePickupPerson']);
            $a->get('/children/{id}/emergency-contacts', [Child::class, 'emergencyContacts']);
            $a->post('/children/{id}/emergency-contacts', [Child::class, 'addEmergencyContact']);
            $a->delete('/emergency-contacts/{id}', [Child::class, 'removeEmergencyContact']);
            $a->get('/children/{id}/health', [Child::class, 'health']);
            $a->put('/children/{id}/health', [Child::class, 'saveHealth']);
            $a->put('/children/{id}/vaccination', [Child::class, 'saveVaccination']);
            $a->put('/children/{id}/fee-bracket', [Child::class, 'setFeeBracket']);
            $a->get('/children/{id}/attendance', [Att::class, 'childHistory']);
            $a->get('/children/{id}/observations', [Dev::class, 'observations']);
            $a->get('/children/{id}/portfolio', [Dev::class, 'portfolio']);
            $a->get('/children/{id}/export', [Priv::class, 'exportChild']);
            $a->post('/children/{id}/erase', [Priv::class, 'eraseChild']);
            $a->get('/guardians', [Guard::class, 'index']);
            $a->get('/guardians/{id}', [Guard::class, 'show']);
            $a->patch('/guardians/{id}', [Guard::class, 'update']);

            // contracts & groups
            $a->get('/contracts', [Ctr::class, 'index']);
            $a->post('/contracts', [Ctr::class, 'store']);
            $a->get('/contracts/{id}', [Ctr::class, 'show']);
            $a->post('/contracts/{id}/change-hours', [Ctr::class, 'changeHours']);
            $a->post('/contracts/{id}/terminate', [Ctr::class, 'terminate']);
            $a->put('/contracts/{id}/settling-period', [Ctr::class, 'settling']);
            $a->get('/contracts/{id}/pdf', [Ctr::class, 'pdf']);
            $a->get('/groups', [Grp::class, 'index']);
            $a->post('/groups', [Grp::class, 'store']);
            $a->get('/groups/{id}', [Grp::class, 'show']);
            $a->patch('/groups/{id}', [Grp::class, 'update']);

            // attendance
            $a->get('/attendance/today', [Att::class, 'today']);
            $a->post('/attendance/check-in', [Att::class, 'checkIn']);
            $a->post('/attendance/check-out', [Att::class, 'checkOut']);
            $a->post('/attendance/absent', [Att::class, 'markAbsent']);
            $a->get('/attendance', [Att::class, 'report']);
            $a->get('/attendance/export', [Att::class, 'export']);
            $a->get('/attendance/stats', [Att::class, 'stats']);
            $a->get('/attendance/daily', [Att::class, 'daily']);
            $a->get('/absence-notices', [Att::class, 'notices']);
            $a->post('/absence-notices', [Att::class, 'reportAbsence']);
            $a->delete('/absence-notices/{id}', [Att::class, 'withdrawNotice']);
            $a->get('/pickup-logs', [Att::class, 'pickupLogs']);

            // communication
            $a->get('/messages', [Com::class, 'threads']);
            $a->post('/messages', [Com::class, 'send']);
            $a->get('/messages/recipients', [Com::class, 'recipients']);
            $a->get('/messages/{id}', [Com::class, 'thread']);
            $a->post('/messages/{id}/reply', [Com::class, 'reply']);
            $a->post('/messages/{id}/read', [Com::class, 'markRead']);
            $a->get('/announcements', [Com::class, 'announcements']);
            $a->post('/announcements', [Com::class, 'publish']);
            $a->post('/announcements/{id}/read', [Com::class, 'announcementRead']);
            $a->get('/announcements/{id}/receipts', [Com::class, 'receipts']);
            $a->get('/notifications', [Com::class, 'notifications']);
            $a->post('/notifications/read-all', [Com::class, 'notificationsReadAll']);
            $a->post('/notifications/{id}/read', [Com::class, 'notificationRead']);

            // consents & events
            $a->get('/consent-forms', [Con::class, 'index']);
            $a->post('/consent-forms', [Con::class, 'store']);
            $a->get('/consent-forms/{id}', [Con::class, 'show']);
            $a->post('/consent-forms/{id}/responses', [Con::class, 'respond']);
            $a->get('/consent-forms/{id}/missing', [Con::class, 'missing']);
            $a->get('/events', [Ev::class, 'index']);
            $a->post('/events', [Ev::class, 'store']);
            $a->delete('/events/{id}', [Ev::class, 'destroy']);
            $a->get('/events.ics', [Ev::class, 'ical']);

            // parent app
            $a->get('/parent/overview', [Par::class, 'overview']);
            $a->get('/parent/children/{id}', [Par::class, 'child']);
            $a->get('/parent/invoices', [Fee::class, 'parentInvoices']);

            // fees & SEPA
            $a->get('/fee-tables', [Fee::class, 'tables']);
            $a->post('/fee-tables', [Fee::class, 'createTable']);
            $a->get('/fee-tables/{id}', [Fee::class, 'table']);
            $a->put('/fee-tables/{id}/brackets', [Fee::class, 'saveBracket']);
            $a->get('/fee-runs', [Fee::class, 'runs']);
            $a->post('/fee-runs', [Fee::class, 'createRun'])->add($idem);
            $a->get('/fee-runs/{id}', [Fee::class, 'run']);
            $a->post('/fee-runs/{id}/confirm', [Fee::class, 'confirm'])->add($idem);
            $a->post('/fee-runs/{id}/sepa-file', [Fee::class, 'sepaFile']);
            $a->get('/fee-runs/{id}/sepa-files/{fileId}', [Fee::class, 'storedSepaFile']);
            $a->get('/mandates', [Fee::class, 'mandates']);
            $a->post('/mandates', [Fee::class, 'createMandate']);
            $a->post('/mandates/{id}/revoke', [Fee::class, 'revokeMandate']);
            $a->get('/payment-returns', [Fee::class, 'returns']);
            $a->get('/payment-returns/reasons', [Fee::class, 'returnReasons']);
            $a->post('/payment-returns', [Fee::class, 'recordReturn'])->add($idem);
            $a->post('/payment-returns/{id}/remind', [Fee::class, 'remind']);
            $a->post('/payment-returns/{id}/resolve', [Fee::class, 'resolve']);
            $a->get('/fee-certificates', [Fee::class, 'certificates']);
            $a->get('/fee-certificates/{childId}/{year}/pdf', [Fee::class, 'certificatePdf']);

            // staff & ratio
            $a->get('/staff', [Stf::class, 'index']);
            $a->post('/staff', [Stf::class, 'store']);
            $a->get('/staff/{id}', [Stf::class, 'show']);
            $a->patch('/staff/{id}', [Stf::class, 'update']);
            $a->post('/staff/{id}/qualifications', [Stf::class, 'addQualification']);
            $a->get('/shifts', [Stf::class, 'shifts']);
            $a->post('/shifts', [Stf::class, 'createShift']);
            $a->delete('/shifts/{id}', [Stf::class, 'deleteShift']);
            $a->post('/shifts/{id}/substitute', [Stf::class, 'substitute']);
            $a->get('/staff-absences', [Stf::class, 'absences']);
            $a->post('/staff-absences', [Stf::class, 'reportAbsence']);
            $a->get('/ratio-check', [Stf::class, 'ratioCheck']);
            $a->get('/ratio-week', [Stf::class, 'ratioWeek']);
            $a->get('/ratio-rules', [Stf::class, 'ratioRules']);
            $a->put('/ratio-rules/{id}', [Stf::class, 'updateRatioRule']);

            // meals
            $a->get('/allergens', [Meal::class, 'allergens']);
            $a->get('/meal-plans', [Meal::class, 'plan']);
            $a->post('/meal-plans', [Meal::class, 'createPlan']);
            $a->post('/meal-plans/{id}/items', [Meal::class, 'addItem']);
            $a->post('/meal-plans/{id}/publish', [Meal::class, 'publish']);
            $a->delete('/meal-items/{id}', [Meal::class, 'deleteItem']);
            $a->get('/meal-orders', [Meal::class, 'orders']);
            $a->put('/meal-orders', [Meal::class, 'setOrder']);
            $a->get('/meal-kitchen', [Meal::class, 'kitchen']);
            $a->get('/meal-billing', [Meal::class, 'billing']);

            // waitlist
            $a->get('/pre-registrations', [Wl::class, 'index']);
            $a->get('/pre-registrations/{id}', [Wl::class, 'show']);
            $a->patch('/pre-registrations/{id}', [Wl::class, 'setStatus']);
            $a->post('/pre-registrations/{id}/convert', [Wl::class, 'convert'])->add($idem);
            $a->get('/place-offers', [Wl::class, 'offers']);
            $a->post('/place-offers', [Wl::class, 'offer']);
            $a->post('/place-offers/{id}/withdraw', [Wl::class, 'withdrawOffer']);
            $a->get('/waitlist-criteria', [Wl::class, 'criteria']);
            $a->put('/waitlist-criteria', [Wl::class, 'saveCriteria']);

            // development
            $a->post('/observations', [Dev::class, 'addObservation']);
            $a->post('/portfolio', [Dev::class, 'addPortfolio']);
            $a->patch('/portfolio/{id}', [Dev::class, 'updatePortfolio']);
            $a->get('/meetings', [Dev::class, 'meetings']);
            $a->post('/meetings', [Dev::class, 'scheduleMeeting']);
            $a->patch('/meetings/{id}', [Dev::class, 'updateMeeting']);

            // carrier & admin
            $a->get('/reports/dashboard', [Rep::class, 'dashboard']);
            $a->get('/reports/occupancy', [Rep::class, 'occupancy']);
            $a->get('/reports/occupancy.csv', [Rep::class, 'occupancyCsv']);
            $a->get('/audit-events', [Rep::class, 'audit']);
            $a->get('/jobs', [Sys::class, 'jobs']);
        })->add(AuthMiddleware::class);
    });
};
