// One-time announcements. Set ACTIVE_ANNOUNCEMENT_ID to null (or another id)
// to stop showing the pop-up and stop delivering alerts to new users.
// The matching server-side flag is the ACTIVE_ANNOUNCEMENT_ID env var.

export const ACTIVE_ANNOUNCEMENT_ID = 'comments-live-2026-12';

export const ANNOUNCEMENTS = {
  'comments-live-2026-12': {
    id: 'comments-live-2026-12',
    title: 'Comments are now live! 💬',
    body: 'You can now comment on your favorite posts, in the Feed and in the Dark Humor and Jokes rooms. Join the conversation, share your reaction and have fun. We\u2019re sorry for the inconvenience while this was unavailable, and thank you for your patience.',
    button: 'Got it',
    secondaryButton: 'Try it now',
    alertText: 'Comments are now live! You can comment on your favorite posts. Sorry for the inconvenience, and thank you for waiting.',
  },
};

export const getActiveAnnouncement = () => (ACTIVE_ANNOUNCEMENT_ID ? ANNOUNCEMENTS[ACTIVE_ANNOUNCEMENT_ID] || null : null);
