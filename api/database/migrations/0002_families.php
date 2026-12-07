<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

// Children, guardians and everything attached to a child.
return static function (Schema $s): void {
    $s->create('kita_groups', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->string('name', 100);
        $t->string('color', 20);
        $t->string('age_band', 10); // u3 | ue3 | mixed
        $t->integer('capacity');
        $t->string('room', 60)->nullable();
        $t->timestamps();
    });

    $s->create('children', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->string('first_name', 100);
        $t->string('last_name', 100);
        $t->date('birth_date');
        $t->string('gender', 10);
        $t->string('street');
        $t->string('zip', 10);
        $t->string('city', 100);
        $t->string('status', 20)->default('active'); // active | archived
        $t->string('fee_bracket', 10)->nullable(); // set by Verwaltung, not computed
        $t->boolean('photo_consent')->default(false);
        $t->date('archived_at')->nullable();
        $t->date('erase_after')->nullable();
        $t->timestamps();
        $t->index(['facility_id', 'status']);
    });

    $s->create('guardians', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('user_id', 'users', 'SET NULL')->nullable();
        $t->string('first_name', 100);
        $t->string('last_name', 100);
        $t->string('email')->nullable();
        $t->string('phone', 40)->nullable();
        $t->string('street');
        $t->string('zip', 10);
        $t->string('city', 100);
        $t->timestamps();
        $t->index(['user_id']);
    });

    $s->create('child_guardians', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('guardian_id', 'guardians');
        $t->string('relation', 30); // mutter | vater | sorgeberechtigt
        $t->boolean('has_custody')->default(true);
        $t->boolean('is_payer')->default(false);
        $t->unique(['child_id', 'guardian_id']);
    });

    $s->create('pickup_persons', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->string('name', 150);
        $t->string('relation', 60);
        $t->string('phone', 40)->nullable();
        $t->date('valid_until')->nullable();
        $t->timestamps();
        $t->index(['child_id']);
    });

    $s->create('emergency_contacts', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->string('name', 150);
        $t->string('relation', 60);
        $t->string('phone', 40);
        $t->integer('priority')->default(1);
        $t->timestamps();
        $t->index(['child_id']);
    });

    // allergies + instructions are visible to educators; details only to Leitung.
    $s->create('health_notes', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->text('allergies')->nullable();
        $t->text('instructions')->nullable();
        $t->text('medical_details')->nullable();
        $t->string('doctor_name', 150)->nullable();
        $t->string('doctor_phone', 40)->nullable();
        $t->timestamps();
        $t->unique(['child_id']);
    });

    // Masernschutz: status and date only, no medical documents.
    $s->create('vaccination_proofs', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->string('status', 30); // nachgewiesen | immun | kontraindikation | ausstehend
        $t->date('proof_date')->nullable();
        $t->foreign('checked_by', 'users', 'SET NULL')->nullable();
        $t->timestamps();
        $t->unique(['child_id']);
    });

    $s->create('group_assignments', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('group_id', 'kita_groups');
        $t->date('valid_from');
        $t->date('valid_to')->nullable();
        $t->index(['group_id', 'valid_to']);
        $t->index(['child_id']);
    });
};
