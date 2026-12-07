import {SiteHeader} from '@/components/landing/site-header';
import './style.css';

export function ReportShell({children}) {
  return <><SiteHeader section="reports"/><main className="ms-reports">{children}</main></>;
}
