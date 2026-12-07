<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

// Carrier (Träger), facilities, users, roles, sessions, audit, jobs.
return static function (Schema $s): void {
    $s->create('carriers', static function (Blueprint $t): void {
        $t->id();
        $t->string('name');
        $t->string('legal_form', 40);
        $t->string('street');
        $t->string('zip', 10);
        $t->string('city', 100);
        $t->string('creditor_id', 40); // SEPA Gläubiger-ID
        $t->string('iban', 40);
        $t->string('bic', 20);
        $t->boolean('is_active')->default(true);
        $t->timestamps();
    });

    $s->create('facilities', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('carrier_id', 'carriers');
        $t->string('name');
        $t->string('short_name', 40);
        $t->string('street');
        $t->string('zip', 10);
        $t->string('city', 100);
        $t->string('phone', 40);
        $t->string('email');
        $t->integer('capacity');
        $t->time('opens_at');
        $t->time('closes_at');
        $t->time('meal_order_cutoff')->default('09:00');
        $t->integer('offer_deadline_days')->default(14);
        $t->timestamps();
    });

    $s->create('users', static function (Blueprint $t): void {
        $t->id();
        // NULL for platform administrators, who belong to no carrier.
        $t->foreign('carrier_id', 'carriers')->nullable();
        $t->string('email');
        $t->string('password_hash');
        $t->string('first_name', 100);
        $t->string('last_name', 100);
        $t->string('locale', 5)->default('de');
        $t->boolean('is_demo')->default(false);
        $t->boolean('is_active')->default(true);
        $t->dateTime('last_login_at')->nullable();
        $t->integer('failed_logins')->default(0);
        $t->dateTime('locked_until')->nullable();
        $t->timestamps();
        $t->unique(['email']);
    });

    $s->create('roles', static function (Blueprint $t): void {
        $t->id();
        $t->string('slug', 40);
        $t->string('name_de', 100);
        $t->string('name_en', 100);
        $t->unique(['slug']);
    });

    // facility_id NULL = carrier-wide (Träger)
    $s->create('user_facility_roles', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('user_id', 'users');
        $t->foreign('facility_id', 'facilities')->nullable();
        $t->foreign('role_id', 'roles');
        $t->index(['user_id']);
    });

    $s->create('refresh_tokens', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('user_id', 'users');
        $t->string('token_hash', 64);
        $t->string('family', 64);
        $t->dateTime('expires_at');
        $t->dateTime('used_at')->nullable();
        $t->dateTime('revoked_at')->nullable();
        $t->string('user_agent')->nullable();
        $t->dateTime('created_at');
        $t->unique(['token_hash']);
        $t->index(['family']);
    });

    $s->create('rate_limits', static function (Blueprint $t): void {
        $t->id();
        $t->string('bucket');
        $t->integer('hits');
        $t->dateTime('window_start');
        $t->unique(['bucket']);
    });

    $s->create('idempotency_keys', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('user_id', 'users');
        $t->string('idem_key', 100);
        $t->string('route', 191);
        $t->integer('status');
        $t->longText('response');
        $t->dateTime('created_at');
        $t->unique(['user_id', 'idem_key']);
    });

    $s->create('audit_events', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('user_id', 'users', 'SET NULL')->nullable();
        $t->foreign('facility_id', 'facilities', 'SET NULL')->nullable();
        $t->string('action', 80);
        $t->string('entity_type', 60);
        $t->integer('entity_id')->nullable();
        $t->text('details')->nullable();
        $t->string('ip', 64)->nullable();
        $t->dateTime('created_at');
        $t->index(['entity_type', 'entity_id']);
        $t->index(['created_at']);
    });

    $s->create('notifications', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('user_id', 'users');
        $t->string('type', 60);
        $t->string('title');
        $t->text('body')->nullable();
        $t->string('link')->nullable();
        $t->dateTime('read_at')->nullable();
        $t->dateTime('created_at');
        $t->index(['user_id', 'read_at']);
    });

    // Simple job table processed by bin/console jobs:run (cron).
    $s->create('jobs', static function (Blueprint $t): void {
        $t->id();
        $t->string('type', 60);
        $t->text('payload')->nullable();
        $t->string('status', 20)->default('pending');
        $t->integer('attempts')->default(0);
        $t->dateTime('run_after');
        $t->dateTime('finished_at')->nullable();
        $t->text('last_error')->nullable();
        $t->dateTime('created_at');
        $t->index(['status', 'run_after']);
    });

    $s->create('attachments', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->string('owner_type', 40);
        $t->integer('owner_id');
        $t->string('file_name');
        $t->string('mime', 100);
        $t->integer('size_bytes');
        $t->string('storage_key');
        $t->foreign('uploaded_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('created_at');
        $t->index(['owner_type', 'owner_id']);
    });
};
