<?php

declare(strict_types=1);

use KitaPlus\Infrastructure\Schema\Blueprint;
use KitaPlus\Infrastructure\Schema\Schema;

// Fees are configurable per carrier: they differ by Land and municipality.
return static function (Schema $s): void {
    $s->create('fee_tables', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('carrier_id', 'carriers');
        $t->string('name');
        $t->date('valid_from');
        $t->date('valid_to')->nullable();
        $t->integer('sibling_discount_percent')->default(0); // per further child
        $t->integer('sibling_discount_max_percent')->default(100);
        $t->bigInteger('meal_price_cents')->default(0); // per ordered meal
        $t->boolean('u3_only')->default(false);
        $t->timestamps();
    });

    // One amount per (income bracket, weekly hours, age band).
    $s->create('fee_brackets', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('fee_table_id', 'fee_tables');
        $t->string('bracket', 10); // A..F, set by administration
        $t->string('label', 100);
        $t->bigInteger('income_up_to_cents')->nullable();
        $t->integer('weekly_hours');
        $t->string('age_band', 10); // u3 | ue3
        $t->bigInteger('amount_cents');
        $t->unique(['fee_table_id', 'bracket', 'weekly_hours', 'age_band']);
    });

    $s->create('sepa_mandates', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('guardian_id', 'guardians');
        $t->string('mandate_ref', 35);
        $t->string('account_holder', 70);
        $t->string('iban', 40);
        $t->string('bic', 20)->nullable();
        $t->date('signed_on');
        $t->string('sequence', 4)->default('FRST'); // FRST | RCUR
        $t->string('status', 20)->default('active'); // active | revoked
        $t->dateTime('revoked_at')->nullable();
        $t->timestamps();
        $t->unique(['mandate_ref']);
    });

    $s->create('fee_runs', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('carrier_id', 'carriers');
        $t->string('period', 7); // YYYY-MM
        $t->string('status', 20)->default('draft'); // draft | confirmed | exported
        $t->date('collection_date');
        $t->bigInteger('total_cents')->default(0);
        $t->integer('item_count')->default(0);
        $t->foreign('created_by', 'users', 'SET NULL')->nullable();
        $t->foreign('confirmed_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('confirmed_at')->nullable();
        $t->dateTime('pre_notified_at')->nullable();
        $t->timestamps();
        $t->unique(['carrier_id', 'period']);
    });

    $s->create('fee_items', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('fee_run_id', 'fee_runs');
        $t->foreign('child_id', 'children');
        $t->foreign('contract_id', 'care_contracts');
        $t->foreign('payer_guardian_id', 'guardians', 'SET NULL')->nullable();
        $t->foreign('mandate_id', 'sepa_mandates', 'SET NULL')->nullable();
        $t->string('kind', 20); // care | meals | reminder_fee | correction
        $t->string('description');
        $t->bigInteger('amount_cents');
        $t->string('status', 20)->default('open'); // open | collected | returned | paid
        $t->string('end_to_end_id', 35)->nullable();
        $t->index(['fee_run_id']);
        $t->index(['child_id']);
    });

    $s->create('sepa_files', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('fee_run_id', 'fee_runs');
        $t->string('message_id', 35);
        $t->integer('transaction_count');
        $t->bigInteger('control_sum_cents');
        $t->longText('xml');
        $t->foreign('created_by', 'users', 'SET NULL')->nullable();
        $t->dateTime('created_at');
    });

    $s->create('payment_returns', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('fee_item_id', 'fee_items');
        $t->string('reason_code', 10); // AC04, AM04, MD06, ...
        $t->bigInteger('return_fee_cents')->default(0);
        $t->date('returned_on');
        $t->string('status', 20)->default('open'); // open | reminded | resolved
        $t->dateTime('reminded_at')->nullable();
        $t->dateTime('resolved_at')->nullable();
        $t->text('note')->nullable();
        $t->dateTime('created_at');
    });

    $s->create('fee_certificates', static function (Blueprint $t): void {
        $t->id();
        $t->foreign('child_id', 'children');
        $t->integer('year');
        $t->bigInteger('care_cents');
        $t->bigInteger('meal_cents');
        $t->dateTime('issued_at');
        $t->foreign('issued_by', 'users', 'SET NULL')->nullable();
        $t->unique(['child_id', 'year']);
    });
};
