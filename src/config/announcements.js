// One-time announcements. Set ACTIVE_ANNOUNCEMENT_ID to null (or another id)
// to stop showing the pop-up and stop delivering alerts to new users.
// The matching server-side flag is the ACTIVE_ANNOUNCEMENT_ID env var.

export const ACTIVE_ANNOUNCEMENT_ID = 'comments-live-2026-12';

export const ANNOUNCEMENTS = {
  'comments-live-2026-12': {
    id: 'comments-live-2026-12',
    title: 'Comments Are Back! 🎉',
    body: 'We apologize for the recent technical issue that temporarily affected the comment section. The issue has now been resolved, and commenting is fully operational again.\n\nYou can now get back to sharing your thoughts, joining conversations and engaging with the Ochi community.\n\nThanks for your patience!',
    button: 'Got it',
    secondaryButton: 'Try it now',
    alertText: 'Comments are back! The comment section is fully operational again. Thanks for your patience!',
  },
};

export const getActiveAnnouncement = () => (ACTIVE_ANNOUNCEMENT_ID ? ANNOUNCEMENTS[ACTIVE_ANNOUNCEMENT_ID] || null : null);
