<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Domain\Money;
use KitaPlus\Domain\SepaDirectDebit;
use KitaPlus\Http\Support\Iban;
use PHPUnit\Framework\TestCase;

final class SepaDirectDebitTest extends TestCase
{
    private function file(): SepaDirectDebit
    {
        return new SepaDirectDebit('KP-202611-1', 'Kinderwelt Rheinland gGmbH', Iban::german('37050198', '1234567890'), 'COLSDE33XXX', 'DE98ZZZ09999999999', '2026-11-15', '2026-11-05T09:00:00');
    }

    public function testBuildsValidPain008WithGroupedSequences(): void
    {
        $sepa = $this->file();
        $sepa->add('E2E-1', Money::cents(11900), 'KP-M-000001', '2024-07-20', 'RCUR', 'Jörg Müller-Straße', Iban::german('37040044', '532013000'), null, 'Elternbeitrag 11/2026');
        $sepa->add('E2E-2', Money::cents(4550), 'KP-M-000002', '2026-10-28', 'FRST', 'Anna Weiß', Iban::german('50010517', '5407324960'), null, 'Elternbeitrag 11/2026');
        $sepa->add('E2E-3', Money::cents(1), 'KP-M-000003', '2023-01-01', 'RCUR', 'Ben Öz', Iban::german('38070024', '1234567'), null, 'Elternbeitrag 11/2026');

        self::assertSame(3, $sepa->count());
        self::assertSame(16451, $sepa->controlSum()->cents);

        $doc = new \DOMDocument();
        self::assertTrue($doc->loadXML($sepa->toXml()));
        $xpath = new \DOMXPath($doc);
        $xpath->registerNamespace('p', 'urn:iso:std:iso:20022:tech:xsd:pain.008.001.08');
        self::assertSame('3', $xpath->evaluate('string(/p:Document/p:CstmrDrctDbtInitn/p:GrpHdr/p:NbOfTxs)'));
        self::assertSame('164.51', $xpath->evaluate('string(/p:Document/p:CstmrDrctDbtInitn/p:GrpHdr/p:CtrlSum)'));
        self::assertSame(2.0, $xpath->evaluate('count(//p:PmtInf)'));
        self::assertSame('2', $xpath->evaluate('string(//p:PmtInf[p:PmtTpInf/p:SeqTp="RCUR"]/p:NbOfTxs)'));
        self::assertSame('DE98ZZZ09999999999', $xpath->evaluate('string(//p:CdtrSchmeId/p:Id/p:PrvtId/p:Othr/p:Id)'));
        // Umlauts are transliterated to the SEPA character set.
        self::assertStringContainsString('Joerg Mueller-Strasse', $sepa->toXml());
    }

    public function testRejectsNonPositiveAmountsAndUnknownSequence(): void
    {
        $sepa = $this->file();
        try {
            $sepa->add('E2E', Money::zero(), 'M', '2024-01-01', 'RCUR', 'X', Iban::german('37040044', '1'), null, 'R');
            self::fail('zero amount accepted');
        } catch (\InvalidArgumentException) {
        }
        $this->expectException(\InvalidArgumentException::class);
        $sepa->add('E2E', Money::cents(1), 'M', '2024-01-01', 'OOFF', 'X', Iban::german('37040044', '1'), null, 'R');
    }

    public function testEmptyFileCannotBeExported(): void
    {
        $this->expectException(\LogicException::class);
        $this->file()->toXml();
    }
}
