<?php

declare(strict_types=1);

namespace KitaPlus\Domain;

use DateTimeImmutable;

/**
 * Points for the waiting list. Criteria and weights come from the facility
 * configuration; this class only applies them.
 */
final class WaitlistScorer
{
    /** @param array<string, int> $points criterion => points (active criteria only) */
    public function __construct(private readonly array $points) {}

    /**
     * @param array{sibling_in_facility: bool, both_parents_working: bool, single_parent: bool, lives_in_municipality: bool, child_birth_date: string, desired_start: string, created_at: string} $application
     * @return array{score: int, breakdown: array<string, int>}
     */
    public function score(array $application, string $today): array
    {
        $breakdown = [];
        $flags = [
            'sibling' => $application['sibling_in_facility'],
            'working' => $application['both_parents_working'],
            'single_parent' => $application['single_parent'],
            'local' => $application['lives_in_municipality'],
        ];
        foreach ($flags as $criterion => $applies) {
            if ($applies && isset($this->points[$criterion])) {
                $breakdown[$criterion] = $this->points[$criterion];
            }
        }
        // Children who reach the legal-claim age (1 year) by the desired start.
        if (isset($this->points['age'])) {
            $ageAtStart = (new DateTimeImmutable($application['child_birth_date']))->diff(new DateTimeImmutable($application['desired_start']));
            if ($ageAtStart->invert === 0 && $ageAtStart->y >= 1) {
                $breakdown['age'] = $this->points['age'];
            }
        }
        // One point (times weight) per full month on the list, capped at 12.
        if (isset($this->points['waiting_time'])) {
            $months = (new DateTimeImmutable(substr($application['created_at'], 0, 10)))->diff(new DateTimeImmutable($today));
            $full = $months->invert === 1 ? 0 : min(12, $months->y * 12 + $months->m);
            if ($full > 0) {
                $breakdown['waiting_time'] = $full * $this->points['waiting_time'];
            }
        }

        return ['score' => array_sum($breakdown), 'breakdown' => $breakdown];
    }
}
