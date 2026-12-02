import { Link } from 'react-router-dom';

const profilePath = (username, userId) => {
  const handle = String(username || '').trim().replace(/^@/, '');
  if (handle) return `/profile/${encodeURIComponent(handle)}`;
  const id = String(userId || '').trim();
  if (id && id !== 'unknown') return `/profile/${encodeURIComponent(id)}`;
  return null;
};

export default function UserLink({ username, userId, onNavigate, className = '', children, ...rest }) {
  const to = profilePath(username, userId);
  if (!to) return <span className={className} {...rest}>{children}</span>;
  return (
    <Link
      to={to}
      onClick={(event) => {
        event.stopPropagation();
        onNavigate?.();
      }}
      className={className}
      {...rest}
    >
      {children}
    </Link>
  );
}

export { profilePath };
