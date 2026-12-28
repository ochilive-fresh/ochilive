import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import ContentGrid from '../src/components/profile/ContentGrid.jsx';
import InlineErrorBoundary from '../src/components/InlineErrorBoundary.jsx';

const Thrower = () => { throw new Error('boom'); };

const items = [
  // Video post whose thumbnailUrl is the video URL (the bug case)
  { id: 'v1', type: 'video', title: 'clip one', mediaUrl: 'https://media.ochilive.cc/a/video.mp4', thumbnailUrl: 'https://media.ochilive.cc/a/video.mp4', views: 10 },
  // Video post with no thumbnail at all
  { id: 'v2', type: 'video', title: 'clip two', mediaUrl: 'https://media.ochilive.cc/a/video2.mp4', thumbnailUrl: '', views: 5 },
  // Video post with a real thumbnail
  { id: 'v3', type: 'video', title: 'clip three', mediaUrl: 'https://media.ochilive.cc/a/video3.mp4', thumbnailUrl: 'https://media.ochilive.cc/a/thumb.jpg', views: 7 },
  // Image post
  { id: 'p1', type: 'image', title: 'photo', mediaUrl: 'https://media.ochilive.cc/a/pic.jpg', thumbnailUrl: 'https://media.ochilive.cc/a/pic.jpg' },
  // Text-only post
  { id: 't1', type: 'text', title: 'just words', description: 'a plain text post' },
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
