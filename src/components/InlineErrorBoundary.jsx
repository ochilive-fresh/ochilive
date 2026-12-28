import { Component } from 'react';

// Section-level error boundary: a single broken item renders `fallback`
// instead of taking down the whole page.
class InlineErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('[boundary] section failed to render', error);
  }

  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

export default InlineErrorBoundary;
