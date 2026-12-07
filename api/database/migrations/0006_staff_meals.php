<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

return static function (Schema $s): void {
    $s->create('staff', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->foreign('user_id', 'users', 'SET NULL')->nullable();
        $t->foreign('group_id', 'kita_groups', 'SET NULL')->nullable(); // home group
        $t->string('first_name', 100);
        $t->string('last_name', 100);
        $t->string('position', 60); // Erzieher/in, Kinderpfleger/in, Leitung, ...
        $t->integer('weekly_hours');
        $t->boolean('counts_for_ratio')->default(true);
        $t->date('employed_since');
        $t->timestamps();
        $t->index(['facility_id']);
    });

    $s->create('staff_qualifications', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('staff_id', 'staff');
        $t->string('title', 150);
        $t->date('obtained_on');
        $t->date('valid_until')->nullable(); // e.g. Erste-Hilfe-Kurs
    });

    $s->create('shifts', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('staff_id', 'staff');
        $t->foreign('group_id', 'kita_groups');
        $t->date('day');
        $t->time('starts_at');
        $t->time('ends_at');
        $t->foreign('substitute_for_id', 'shifts', 'SET NULL')->nullable();
        $t->index(['group_id', 'day']);
        $t->index(['staff_id', 'day']);
    });

    $s->create('staff_absences', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('staff_id', 'staff');
        $t->date('date_from');
        $t->date('date_to');
        $t->string('reason', 20); // krank | urlaub | fortbildung
        $t->dateTime('created_at');
        $t->index(['staff_id', 'date_from']);
    });

    // Minimum ratio of educators to children (configurable per Land).
    $s->create('ratio_rules', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('carrier_id', 'carriers');
        $t->string('age_band', 10); // u3 | ue3 | mixed
        $t->integer('children_per_staff');
        $t->string('label', 150);
        $t->unique(['carrier_id', 'age_band']);
    });

    $s->create('allergens', static function (Blueprint $t): void {
        $t->id();
        $t->string('code', 5); // EU LMIV letters A..N
        $t->string('name_de', 100);
        $t->string('name_en', 100);
        $t->unique(['code']);
    });

    $s->create('meal_plans', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('facility_id', 'facilities');
        $t->date('week_start');
        $t->boolean('published')->default(false);
        $t->timestamps();
        $t->unique(['facility_id', 'week_start']);
    });

    $s->create('meal_items', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('meal_plan_id', 'meal_plans');
        $t->date('day');
        $t->string('course', 20); // fruehstueck | mittag | snack
        $t->string('title');
        $t->boolean('vegetarian')->default(false);
        $t->index(['meal_plan_id', 'day']);
    });

    $s->create('meal_item_allergens', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('meal_item_id', 'meal_items');
        $t->foreign('allergen_id', 'allergens');
        $t->unique(['meal_item_id', 'allergen_id']);
    });

    $s->create('meal_orders', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->date('day');
        $t->string('status', 20)->default('ordered'); // ordered | cancelled
        $t->foreign('changed_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('changed_at');
        $t->unique(['child_id', 'day']);
    });
};
