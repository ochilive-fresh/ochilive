import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import ContentGrid from '../src/components/profile/ContentGrid.jsx';
import InlineErrorBoundary from '../src/components/InlineErrorBoundary.jsx';

const Thrower = () => { throw new Error('boom'); };

const TINY_IMG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const items = [
  // Video post whose thumbnailUrl is the video URL (the bug case)
  { id: 'v1', type: 'video', title: 'clip one', mediaUrl: 'https://media.ochilive.cc/a/video.mp4', thumbnailUrl: 'https://media.ochilive.cc/a/video.mp4', views: 10 },
  // Video post with no thumbnail at all
  { id: 'v2', type: 'video', title: 'clip two', mediaUrl: 'https://media.ochilive.cc/a/video2.mp4', thumbnailUrl: '', views: 5 },
  // Video post with a real thumbnail
  { id: 'v3', type: 'video', title: 'clip three', mediaUrl: 'https://media.ochilive.cc/a/video3.mp4', thumbnailUrl: TINY_IMG, views: 7 },
  // Image post
  { id: 'p1', type: 'image', title: 'photo', mediaUrl: TINY_IMG, thumbnailUrl: TINY_IMG },
  // Text-only post
  { id: 't1', type: 'text', title: 'just words', description: 'a plain text post' },
  // Post with nearly every field missing/null
  { id: 'n1', type: 'video' },
  // Post with explicit nulls and a broken media URL
  { id: 'n2', type: 'video', title: null, description: null, mediaUrl: null, thumbnailUrl: null, views: null },
  // Post with a very long caption and weird types
  { id: 'n3', type: 'image', title: 'x'.repeat(500), description: 'y'.repeat(2000), mediaUrl: '/missing-test-image.jpg', thumbnailUrl: '/missing-test-image.jpg', views: 'not-a-number' },
];

function App() {
  return (
    <MemoryRouter>
      <div id="grid">
        <ContentGrid items={items} />
      </div>
      <div id="boundary-test">
        <InlineErrorBoundary fallback={<p id="fallback">safe fallback</p>}>
          <Thrower />
        </InlineErrorBoundary>
        <p id="after">still alive</p>
      </div>
    </MemoryRouter>
  );
}

createRoot(document.getElementById('root')).render(<App />);
