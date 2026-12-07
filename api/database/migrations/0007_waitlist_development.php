<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

return static function (Schema $s): void {
    $s->create('pre_registrations', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->string('reference', 20);
        $t->string('access_token_hash', 64);
        $t->string('child_first_name', 100);
        $t->string('child_last_name', 100);
        $t->date('child_birth_date');
        $t->date('desired_start');
        $t->integer('desired_hours');
        $t->string('guardian_first_name', 100);
        $t->string('guardian_last_name', 100);
        $t->string('guardian_email');
        $t->string('guardian_phone', 40)->nullable();
        $t->string('street');
        $t->string('zip', 10);
        $t->string('city', 100);
        $t->boolean('sibling_in_facility')->default(false);
        $t->boolean('both_parents_working')->default(false);
        $t->boolean('single_parent')->default(false);
        $t->boolean('lives_in_municipality')->default(true);
        $t->text('note')->nullable();
        $t->string('status', 20)->default('waiting'); // waiting | offered | accepted | declined | withdrawn | contracted
        $t->foreign('child_id', 'children', 'SET NULL')->nullable(); // set once contracted
        $t->dateTime('privacy_accepted_at');
        $t->timestamps();
        $t->unique(['reference']);
        $t->index(['facility_id', 'status']);
    });

    $s->create('waitlist_criteria', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->string('criterion', 40); // sibling | working | single_parent | local | age | waiting_time
        $t->string('label', 150);
        $t->integer('points');
        $t->boolean('active')->default(true);
        $t->unique(['facility_id', 'criterion']);
    });

    $s->create('waitlist_scores', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('pre_registration_id', 'pre_registrations');
        $t->integer('score');
        $t->text('breakdown');
        $t->dateTime('computed_at');
        $t->unique(['pre_registration_id']);
    });

    $s->create('place_offers', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('pre_registration_id', 'pre_registrations');
        $t->foreign('group_id', 'kita_groups', 'SET NULL')->nullable();
        $t->date('start_date');
        $t->integer('weekly_hours');
        $t->dateTime('expires_at');
        $t->string('status', 20)->default('open'); // open | accepted | declined | expired
        $t->foreign('offered_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('responded_at')->nullable();
        $t->dateTime('created_at');
        $t->index(['status', 'expires_at']);
    });

    $s->create('observations', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('author_id', 'users');
        $t->string('area', 40); // sprache | motorik | sozial | kognitiv | kreativ
        $t->text('text');
        $t->date('observed_on');
        $t->dateTime('created_at');
        $t->index(['child_id', 'observed_on']);
    });

    $s->create('portfolio_entries', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('author_id', 'users');
        $t->string('title');
        $t->text('text');
        $t->date('entry_date');
        $t->boolean('shared_with_parents')->default(false);
        $t->foreign('attachment_id', 'attachments', 'SET NULL')->nullable();
        $t->dateTime('created_at');
        $t->index(['child_id', 'entry_date']);
    });

    $s->create('parent_meetings', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('staff_user_id', 'users');
        $t->dateTime('scheduled_at');
        $t->string('status', 20)->default('planned'); // planned | done | cancelled
        $t->text('agenda')->nullable();
        $t->text('protocol')->nullable();
        $t->boolean('protocol_shared')->default(false);
        $t->timestamps();
        $t->index(['child_id']);
    });

    // DSGVO requests (Art. 15 export / Art. 17 erasure) are logged.
    $s->create('data_requests', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('requested_by', 'users', 'SET NULL')->nullable();
        $t->string('kind', 20); // export | erase
        $t->string('subject_type', 20);
        $t->integer('subject_id');
        $t->string('status', 20);
        $t->dateTime('created_at');
    });
};
