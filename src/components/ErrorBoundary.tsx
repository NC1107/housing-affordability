import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  failed: boolean
}

/** Keeps a bad share link or an unexpected render error from leaving a blank page. */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AffordZip failed to render', error, info.componentStack)
  }

  private reset = () => {
    window.location.assign(window.location.pathname)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="flex h-full items-center justify-center bg-white p-6">
        <div className="max-w-md space-y-3 text-center">
          <h1 className="text-xl font-bold text-gray-900">Something went wrong</h1>
          <p className="text-sm text-gray-600">
            The page could not show your results. This can happen with an out-of-date or edited link. Starting over clears the link settings.
          </p>
          <button
            type="button"
            onClick={this.reset}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent-hover"
          >
            Start over
          </button>
        </div>
      </div>
    )
  }
}
