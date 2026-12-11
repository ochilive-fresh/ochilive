// Terms and Agreements — edit this file to change the text or bump the version.
// Bumping TERMS_VERSION makes every user accept again at their next sign-in.

export const TERMS_VERSION = '2026-12-11-v1';
export const TERMS_LAST_UPDATED = 'December 11, 2026';
export const TERMS_SUMMARY = 'Please review and accept our terms to continue.';

// REQUIRE_SCROLL_TO_ACCEPT: when true, the checkbox stays disabled until the user
// has opened the full reader OR scrolled the short box to the end.
export const REQUIRE_SCROLL_TO_ACCEPT = false;

// Short text shown inside the scrollable box in the modal.
export const TERMS_SHORT = `[Your short summary of the Terms and Agreements goes here. Replace this text in src/config/terms.js.]

By continuing you agree to the key points below. Tap "Read full Terms and Agreements" for the complete text.`;

// Full terms. Structured sections: { heading, body } where body is an array of
// blocks: { type: 'p' | 'list', text } — list items are strings.
export const TERMS_FULL = [
  {
    heading: 'Acceptance of terms',
    body: [
      { type: 'p', text: '[Placeholder: by creating an account or using Ochi Live you agree to these Terms and Agreements.]' },
    ],
  },
  {
    heading: 'Your account',
    body: [
      { type: 'p', text: '[Placeholder: you are responsible for your account, keeping your password secure, and activity under your account.]' },
    ],
  },
  {
    heading: 'Content you post',
    body: [
      { type: 'p', text: '[Placeholder: you keep ownership of your content and grant Ochi Live a license to display it in the app.]' },
      { type: 'list', items: [
        '[Placeholder: do not post illegal, harmful, or abusive content.]',
        '[Placeholder: you are responsible for what you post.]',
      ] },
    ],
  },
  {
    heading: 'Contests and prizes',
    body: [
      { type: 'p', text: '[Placeholder: weekly room contests, eligibility, and prize payout rules go here.]' },
    ],
  },
  {
    heading: 'Privacy',
    body: [
      { type: 'p', text: '[Placeholder: how Ochi Live collects, uses, and protects your data goes here.]' },
    ],
  },
  {
    heading: 'Changes to these terms',
    body: [
      { type: 'p', text: '[Placeholder: we may update these terms; continued use after changes means acceptance.]' },
    ],
  },
  {
    heading: 'Contact',
    body: [
      { type: 'p', text: '[Placeholder: contact email or support link goes here.]' },
    ],
  },
];

// Optional privacy policy full text (same structure). Leave empty to hide the link.
export const PRIVACY_FULL = [];
