import { toPaisa, mulDivR } from './money.js';
import { addMonths, yearOf } from './dates.js';
import { checkLimits, checkRate, checkDate } from './shared.js';

const roundDiv = (num, den, mode) => { // BigInt num/den with the configured rounding, result as Number
  let q = num / den;
  const r = num % den, twice = r * 2n;
  if (mode === 'ceil') { if (r > 0n) q += 1n; }
  else if (mode === 'bankers') { if (twice > den || (twice === den && q % 2n === 1n)) q += 1n; }
  else if (mode !== 'floor' && mode !== 'truncate') { if (twice >= den) q += 1n; } // half_up
  return Number(q);
};

/** Informational only (not used for any payable amount): the reducing-balance rate that gives the same EMI as a flat-rate loan. */
function equivalentReducingRatePct(P, emi, n) {
  const f = (r) => (r === 0 ? P / n : (P * r) / (1 - (1 + r) ** -n)) - emi;
  let lo = 0, hi = 1; // monthly rate
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) hi = mid; else lo = mid; }
  return ((lo + hi) / 2) * 12 * 100;
}

/**
 * Loan / EMI calculator.
 * method 'reducing' (default): standard EMI on the reducing balance, EMI = P r (1+r)^n / ((1+r)^n - 1), r = rate/12.
 *   Computed with exact BigInt arithmetic; each month's interest = outstanding x r, and the LAST instalment is adjusted
 *   so the loan closes at exactly zero.
 * method 'flat': interest = P x rate x years on the ORIGINAL amount, spread equally across the instalments.
 * Optional upfront charges: processing fee (% of loan) and other flat charges; they are paid up front, so
 * net amount received = loan - upfront charges. The first EMI falls one month after the disbursement (opening) date.
 *
 * input: {amount, ratePercent, tenureMonths, method, openingDate, processingFeePercent?, otherFees?}
 */
export function calcLoan(input, cfg) {
  const R = cfg.rounding;
  const errors = [];
  const P = toPaisa(input.amount);
  const bp = toPaisa(input.ratePercent);
  const n = Number(input.tenureMonths);
  const open = input.openingDate;
  const method = input.method === 'flat' ? 'flat' : 'reducing';
  const feeBlank = input.processingFeePercent === undefined || String(input.processingFeePercent).trim() === '';
  const feeBp = feeBlank ? 0 : toPaisa(input.processingFeePercent);
  const otherBlank = input.otherFees === undefined || String(input.otherFees).trim() === '';
  const other = otherBlank ? 0 : toPaisa(input.otherFees);
  checkLimits(P, 'loan', cfg, errors);
  checkRate(bp, errors);
  checkDate(open, errors);
  if (!Number.isInteger(n) || n < 1 || n > 600) errors.push('tenure_invalid');
  if (!(feeBp >= 0) || feeBp > 10000) errors.push('fee_invalid');
  if (!(other >= 0)) errors.push('fee_invalid');
  if (errors.length) return { errors };

  const D = 120000; // 12 months x 10,000 (rate is held in hundredths of a percent)
  let emi, totalInterest;
  const months = [];
  let balance = P, interestSum = 0, paidSum = 0;

  if (method === 'reducing') {
    if (bp === 0) emi = roundDiv(BigInt(P), BigInt(n), R.mode);
    else {
      const N = BigInt(D + bp), Dn = BigInt(D) ** BigInt(n), Nn = N ** BigInt(n);
      emi = roundDiv(BigInt(P) * BigInt(bp) * Nn, BigInt(D) * (Nn - Dn), R.mode);
    }
    for (let k = 1; k <= n; k++) {
      const interest = mulDivR(balance, bp, D, R);
      let principal = emi - interest;
      if (k === n || principal > balance) principal = balance; // final instalment clears the loan exactly
      const pay = principal + interest;
      const closing = balance - principal;
      months.push({ n: k, date: addMonths(open, k), opening: balance, emi: pay, interest, principal, closing });
      interestSum += interest; paidSum += pay; balance = closing;
    }
    totalInterest = interestSum;
  } else {
    totalInterest = mulDivR(P, bp * n, D, R);
    emi = roundDiv(BigInt(P + totalInterest), BigInt(n), R.mode); // equal instalment; the last one absorbs rounding
    const baseI = Math.floor(totalInterest / n);
    let intLeft = totalInterest;
    for (let k = 1; k <= n; k++) {
      const interest = k === n ? intLeft : baseI;
      const principal = k === n ? balance : emi - interest;
      const closing = balance - principal;
      months.push({ n: k, date: addMonths(open, k), opening: balance, emi: principal + interest, interest, principal, closing });
      paidSum += principal + interest; balance = closing; intLeft -= interest;
    }
  }

  const processingFee = mulDivR(P, feeBp, 10000, R);
  const upfront = processingFee + other;
  const totalPayable = P + totalInterest;
  const byYear = new Map();
  for (const m of months) {
    const y = yearOf(m.date);
    const row = byYear.get(y) || { year: y, emi: 0, interest: 0, principal: 0, closing: 0 };
    row.emi += m.emi; row.interest += m.interest; row.principal += m.principal; row.closing = m.closing;
    byYear.set(y, row);
  }
  const summary = {
    principal: P, ratePct: bp / 100, tenureMonths: n, emi, lastEmi: months[n - 1].emi, totalInterest, totalPayable,
    processingFee, otherFees: other, upfront, netDisbursed: P - upfront, totalCost: totalInterest + upfront,
    interestSharePct: totalPayable ? (totalInterest / totalPayable) * 100 : 0,
    firstEmiDate: months[0].date, lastEmiDate: months[n - 1].date, openingDate: open, method,
    equivalentRatePct: method === 'flat' && bp > 0 ? equivalentReducingRatePct(P, emi, n) : null,
  };
  return {
    errors: [], summary, months,
    years: [...byYear.keys()].sort((a, b) => a - b).map((y) => byYear.get(y)),
    meta: { method, rounding: R, paid: paidSum },
  };
}
