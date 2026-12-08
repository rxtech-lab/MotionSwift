import {ReportShell} from './(reports)/shell';
import SiteDocument from '@/components/site-document';
import ReportNotFound from './(reports)/not-found';

export default function NotFound() {
  return <SiteDocument><ReportShell><ReportNotFound/></ReportShell></SiteDocument>;
}
