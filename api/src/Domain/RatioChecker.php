<?php

declare(strict_types=1);

namespace KitaPlus\Domain;

/**
 * Staffing ratio check (Personalschlüssel). For each hour slot the number
 * of educators on shift must be at least ceil(children / children_per_staff).
 */
final class RatioChecker
{
    /** @param array<string, int> $childrenPerStaff age band => children per educator */
    public function __construct(private readonly array $childrenPerStaff) {}

    public function requiredStaff(int $children, string $ageBand): int
    {
        if ($children <= 0) {
            return 0;
        }
        $per = $this->childrenPerStaff[$ageBand] ?? $this->childrenPerStaff['mixed'] ?? null;
        if ($per === null || $per <= 0) {
            throw new \DomainException('Kein Personalschlüssel für ' . $ageBand . ' hinterlegt.');
        }

        return (int) ceil($children / $per);
    }

    /**
     * @param list<array{start: string, end: string}> $shifts staff shifts (HH:MM)
     * @param list<array{start: string, end: string}> $childTimes booked times per present child
     * @param list<int> $hours hour slots to check, e.g. [7, 8, ..., 16]
     * @return list<array{hour: int, children: int, staff: int, required: int, ok: bool}>
     */
    public function check(array $shifts, array $childTimes, string $ageBand, array $hours): array
    {
        $result = [];
        foreach ($hours as $hour) {
            $slotStart = sprintf('%02d:00', $hour);
            $slotEnd = sprintf('%02d:00', $hour + 1);
            $staff = count(array_filter($shifts, static fn(array $s): bool => $s['start'] < $slotEnd && $s['end'] > $slotStart));
            $children = count(array_filter($childTimes, static fn(array $c): bool => $c['start'] < $slotEnd && $c['end'] > $slotStart));
            $required = $this->requiredStaff($children, $ageBand);
            $result[] = ['hour' => $hour, 'children' => $children, 'staff' => $staff, 'required' => $required, 'ok' => $staff >= $required];
        }

        return $result;
    }
}
