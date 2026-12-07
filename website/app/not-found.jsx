import {ReportShell} from './(reports)/shell';

export default function NotFound() {
  return <ReportShell><p className="eyebrow">404</p><h1>Report not found</h1><p>This pull request, attempt or timing is unavailable.</p><a className="button" href="/benchmarks">View benchmarks →</a></ReportShell>;
}
