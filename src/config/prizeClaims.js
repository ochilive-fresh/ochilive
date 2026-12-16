// Prize claim UI config. The authoritative bank list and payout-method
// definitions come from GET /claims/config; this file only holds labels and
// form field metadata for the claim sheet.

export const CLAIM_CURRENCIES = [
  { key: 'NGN', label: 'Naira (NGN)' },
  { key: 'USD', label: 'US Dollar (USD)' },
];

export const USD_METHOD_LABELS = {
  usd_bank: 'USD bank account',
  usd_email: 'Wise or PayPal email',
  usd_crypto: 'Crypto wallet',
};

export const CLAIM_SUBMITTED_LABEL = 'Claim submitted';

export const CLAIM_STATUS_LABELS = {
  pending: 'Pending review',
  paid: 'Paid',
  rejected: 'Rejected',
};
