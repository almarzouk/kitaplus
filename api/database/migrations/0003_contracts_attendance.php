<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

return static function (Schema $s): void {
    $s->create('care_contracts', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('facility_id', 'facilities');
        $t->string('contract_no', 40);
        $t->date('start_date');
        $t->date('end_date')->nullable();
        $t->string('status', 20)->default('active'); // active | terminated | ended
        $t->boolean('meals_included')->default(true);
        $t->text('notes')->nullable();
        $t->timestamps();
        $t->unique(['contract_no']);
        $t->index(['facility_id', 'status']);
    });

    // History of booked hours; the row valid in a month drives the fee.
    $s->create('booking_schedules', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('contract_id', 'care_contracts');
        $t->integer('weekly_hours'); // 25 | 35 | 45
        $t->time('daily_start');
        $t->time('daily_end');
        $t->date('valid_from');
        $t->date('valid_to')->nullable();
        $t->dateTime('created_at');
        $t->index(['contract_id']);
    });

    $s->create('settling_periods', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('contract_id', 'care_contracts');
        $t->date('start_date');
        $t->date('end_date');
        $t->string('model', 40)->default('berliner');
        $t->foreign('mentor_staff_id', 'users', 'SET NULL')->nullable();
        $t->text('notes')->nullable();
        $t->unique(['contract_id']);
    });

    $s->create('attendance_records', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('group_id', 'kita_groups');
        $t->date('day');
        $t->dateTime('check_in_at')->nullable();
        $t->dateTime('check_out_at')->nullable();
        $t->foreign('checked_in_by', 'users', 'SET NULL')->nullable();
        $t->foreign('checked_out_by', 'users', 'SET NULL')->nullable();
        $t->string('status', 20); // present | absent_sick | absent_excused | absent_unexcused
        $t->unique(['child_id', 'day']);
        $t->index(['group_id', 'day']);
    });

    $s->create('absence_notices', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->foreign('reported_by', 'users', 'SET NULL')->nullable();
        $t->date('date_from');
        $t->date('date_to');
        $t->string('reason', 20); // krank | urlaub | sonstiges
        $t->text('note')->nullable();
        $t->dateTime('created_at');
        $t->index(['child_id', 'date_from']);
    });

    // Who picked the child up. pickup_person_id NULL means a guardian.
    $s->create('pickup_logs', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('attendance_id', 'attendance_records');
        $t->foreign('guardian_id', 'guardians', 'SET NULL')->nullable();
        $t->foreign('pickup_person_id', 'pickup_persons', 'SET NULL')->nullable();
        $t->string('picked_up_by_name', 150);
        $t->foreign('recorded_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('created_at');
        $t->index(['attendance_id']);
    });
};
