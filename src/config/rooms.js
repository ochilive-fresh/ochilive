export const ROOM_INFO = {
  'dark-humor': {
    key: 'dark-humor',
    label: 'Dark Humor',
    avatar: '/room-assets/dark-humor.jpeg',
    emoji: '💀',
    rules: [
      'Contest runs weekly from Sunday to Saturday.',
      'Post with the most likes at the end of the week wins the contest.',
      'Post has to be “Dark Humor” related to win the contest.',
      'Multiple entries allowed.',
    ],
  },
  jokes: {
    key: 'jokes',
    label: 'Jokes',
    avatar: '/room-assets/jokes.jpeg',
    emoji: '😂',
    rules: [
      'Contest runs weekly from Sunday to Saturday.',
      'Post with the most likes at the end of the week wins the contest.',
      'Post has to be “Funny Jokes” related to win the contest.',
      'Multiple entries allowed.',
    ],
  },
};

export const getRoomInfo = (roomKey, fallbackLabel = '') => {
  const known = ROOM_INFO[roomKey];
  if (known) return known;
  const label = fallbackLabel || String(roomKey || 'Room').replace(/-/g, ' ');
  return { key: roomKey, label, avatar: null, emoji: null, rules: [] };
};

// Rooms page subtitle. Parts render inline; { text, nowrap: true } stays on one line.
export const ROOMS_SUBTITLE = [
  'Join our fun community, compete for likes and win ',
  { text: 'prizes💸', nowrap: true },
  ' every week.',
];
