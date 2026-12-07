<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

return static function (Schema $s): void {
    $s->create('messages', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->foreign('sender_id', 'users');
        $t->foreign('child_id', 'children', 'SET NULL')->nullable();
        $t->foreign('parent_id', 'messages')->nullable(); // reply thread root
        $t->string('subject');
        $t->text('body');
        $t->dateTime('created_at');
        $t->index(['facility_id', 'created_at']);
        $t->index(['parent_id']);
    });

    $s->create('message_recipients', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('message_id', 'messages');
        $t->foreign('user_id', 'users');
        $t->dateTime('read_at')->nullable();
        $t->unique(['message_id', 'user_id']);
        $t->index(['user_id', 'read_at']);
    });

    // Announcements go to a facility or a single group; read receipts tracked.
    $s->create('announcements', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->foreign('group_id', 'kita_groups', 'SET NULL')->nullable();
        $t->foreign('author_id', 'users');
        $t->string('title');
        $t->text('body');
        $t->boolean('requires_read_receipt')->default(true);
        $t->dateTime('published_at');
        $t->index(['facility_id', 'published_at']);
    });

    $s->create('announcement_reads', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('announcement_id', 'announcements');
        $t->foreign('user_id', 'users');
        $t->dateTime('read_at');
        $t->unique(['announcement_id', 'user_id']);
    });

    $s->create('consent_forms', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->foreign('group_id', 'kita_groups', 'SET NULL')->nullable();
        $t->foreign('author_id', 'users');
        $t->string('kind', 30); // ausflug | foto | sonstiges
        $t->string('title');
        $t->text('description');
        $t->date('event_date')->nullable();
        $t->date('due_date');
        $t->dateTime('created_at');
        $t->index(['facility_id']);
    });

    $s->create('consent_responses', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('consent_form_id', 'consent_forms');
        $t->foreign('child_id', 'children');
        $t->foreign('guardian_user_id', 'users');
        $t->string('answer', 10); // yes | no
        $t->text('comment')->nullable();
        $t->dateTime('answered_at');
        $t->unique(['consent_form_id', 'child_id']);
    });

    $s->create('events', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->foreign('group_id', 'kita_groups', 'SET NULL')->nullable();
        $t->string('title');
        $t->text('description')->nullable();
        $t->dateTime('starts_at');
        $t->dateTime('ends_at');
        $t->string('location', 150)->nullable();
        $t->boolean('closed_day')->default(false); // Schließtag
        $t->foreign('created_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('created_at');
        $t->index(['facility_id', 'starts_at']);
    });
};
