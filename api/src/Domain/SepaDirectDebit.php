<?php

declare(strict_types=1);

namespace KitaPlus\Domain;

use DOMDocument;
use DOMElement;

/**
 * Builds a SEPA Core Direct Debit file (pain.008.001.08) grouped into one
 * payment information block per sequence type (FRST / RCUR).
 */
final class SepaDirectDebit
{
    /** @var list<array{end_to_end_id: string, amount: Money, mandate_ref: string, signed_on: string, sequence: string, debtor_name: string, debtor_iban: string, debtor_bic: string|null, remittance: string}> */
    private array $transactions = [];

    public function __construct(
        private readonly string $messageId,
        private readonly string $creditorName,
        private readonly string $creditorIban,
        private readonly string $creditorBic,
        private readonly string $creditorId,
        private readonly string $collectionDate,
        private readonly string $createdAt,
    ) {}

    public function add(string $endToEndId, Money $amount, string $mandateRef, string $signedOn, string $sequence, string $debtorName, string $debtorIban, ?string $debtorBic, string $remittance): void
    {
        if ($amount->cents <= 0) {
            throw new \InvalidArgumentException('SEPA amounts must be positive');
        }
        if (!in_array($sequence, ['FRST', 'RCUR'], true)) {
            throw new \InvalidArgumentException('Unsupported sequence type ' . $sequence);
        }
        $this->transactions[] = [
            'end_to_end_id' => $endToEndId,
            'amount' => $amount,
            'mandate_ref' => $mandateRef,
            'signed_on' => $signedOn,
            'sequence' => $sequence,
            'debtor_name' => $debtorName,
            'debtor_iban' => $debtorIban,
            'debtor_bic' => $debtorBic,
            'remittance' => $remittance,
        ];
    }

    public function count(): int
    {
        return count($this->transactions);
    }

    public function controlSum(): Money
    {
        $sum = Money::zero();
        foreach ($this->transactions as $t) {
            $sum = $sum->add($t['amount']);
        }

        return $sum;
    }

    public function toXml(): string
    {
        if ($this->transactions === []) {
            throw new \LogicException('No transactions to export');
        }
        $doc = new DOMDocument('1.0', 'UTF-8');
        $doc->formatOutput = true;
        $root = $doc->createElementNS('urn:iso:std:iso:20022:tech:xsd:pain.008.001.08', 'Document');
        $doc->appendChild($root);
        $init = $this->el($doc, $root, 'CstmrDrctDbtInitn');

        $header = $this->el($doc, $init, 'GrpHdr');
        $this->el($doc, $header, 'MsgId', $this->messageId);
        $this->el($doc, $header, 'CreDtTm', $this->createdAt);
        $this->el($doc, $header, 'NbOfTxs', (string) $this->count());
        $this->el($doc, $header, 'CtrlSum', $this->controlSum()->toDecimalString());
        $this->el($doc, $this->el($doc, $header, 'InitgPty'), 'Nm', self::text($this->creditorName, 70));

        $bySequence = [];
        foreach ($this->transactions as $t) {
            $bySequence[$t['sequence']][] = $t;
        }
        ksort($bySequence);
        foreach ($bySequence as $sequence => $transactions) {
            $sum = Money::zero();
            foreach ($transactions as $t) {
                $sum = $sum->add($t['amount']);
            }
            $pmt = $this->el($doc, $init, 'PmtInf');
            $this->el($doc, $pmt, 'PmtInfId', substr($this->messageId . '-' . $sequence, 0, 35));
            $this->el($doc, $pmt, 'PmtMtd', 'DD');
            $this->el($doc, $pmt, 'NbOfTxs', (string) count($transactions));
            $this->el($doc, $pmt, 'CtrlSum', $sum->toDecimalString());
            $tp = $this->el($doc, $pmt, 'PmtTpInf');
            $this->el($doc, $this->el($doc, $tp, 'SvcLvl'), 'Cd', 'SEPA');
            $this->el($doc, $this->el($doc, $tp, 'LclInstrm'), 'Cd', 'CORE');
            $this->el($doc, $tp, 'SeqTp', $sequence);
            $this->el($doc, $pmt, 'ReqdColltnDt', $this->collectionDate);
            $this->el($doc, $this->el($doc, $pmt, 'Cdtr'), 'Nm', self::text($this->creditorName, 70));
            $this->el($doc, $this->el($doc, $this->el($doc, $pmt, 'CdtrAcct'), 'Id'), 'IBAN', $this->creditorIban);
            $this->el($doc, $this->el($doc, $this->el($doc, $pmt, 'CdtrAgt'), 'FinInstnId'), 'BICFI', $this->creditorBic);
            $this->el($doc, $pmt, 'ChrgBr', 'SLEV');
            $schme = $this->el($doc, $this->el($doc, $this->el($doc, $pmt, 'CdtrSchmeId'), 'Id'), 'PrvtId');
            $other = $this->el($doc, $schme, 'Othr');
            $this->el($doc, $other, 'Id', $this->creditorId);
            $this->el($doc, $this->el($doc, $other, 'SchmeNm'), 'Prtry', 'SEPA');

            foreach ($transactions as $t) {
                $tx = $this->el($doc, $pmt, 'DrctDbtTxInf');
                $this->el($doc, $this->el($doc, $tx, 'PmtId'), 'EndToEndId', $t['end_to_end_id']);
                $amount = $this->el($doc, $tx, 'InstdAmt', $t['amount']->toDecimalString());
                $amount->setAttribute('Ccy', 'EUR');
                $mandate = $this->el($doc, $this->el($doc, $tx, 'DrctDbtTx'), 'MndtRltdInf');
                $this->el($doc, $mandate, 'MndtId', $t['mandate_ref']);
                $this->el($doc, $mandate, 'DtOfSgntr', $t['signed_on']);
                $agent = $this->el($doc, $this->el($doc, $tx, 'DbtrAgt'), 'FinInstnId');
                if ($t['debtor_bic'] !== null && $t['debtor_bic'] !== '') {
                    $this->el($doc, $agent, 'BICFI', $t['debtor_bic']);
                } else {
                    $this->el($doc, $this->el($doc, $agent, 'Othr'), 'Id', 'NOTPROVIDED');
                }
                $this->el($doc, $this->el($doc, $tx, 'Dbtr'), 'Nm', self::text($t['debtor_name'], 70));
                $this->el($doc, $this->el($doc, $this->el($doc, $tx, 'DbtrAcct'), 'Id'), 'IBAN', $t['debtor_iban']);
                $this->el($doc, $this->el($doc, $tx, 'RmtInf'), 'Ustrd', self::text($t['remittance'], 140));
            }
        }

        return (string) $doc->saveXML();
    }

    private function el(DOMDocument $doc, DOMElement $parent, string $name, ?string $value = null): DOMElement
    {
        $element = $doc->createElement($name);
        if ($value !== null) {
            $element->appendChild($doc->createTextNode($value));
        }
        $parent->appendChild($element);

        return $element;
    }

    /**
     * Restricts text to the SEPA Latin character set; umlauts are
     * transliterated as German banks expect.
     */
    public static function text(string $value, int $max): string
    {
        $value = strtr($value, ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'Ä' => 'Ae', 'Ö' => 'Oe', 'Ü' => 'Ue', 'ß' => 'ss', 'é' => 'e', 'è' => 'e', 'á' => 'a', 'ç' => 'c', 'ñ' => 'n']);
        $value = (string) preg_replace("/[^A-Za-z0-9\\/\\-?:().,'+ ]/", ' ', $value);
        $value = trim((string) preg_replace('/\s+/', ' ', $value));

        return substr($value, 0, $max);
    }
}
