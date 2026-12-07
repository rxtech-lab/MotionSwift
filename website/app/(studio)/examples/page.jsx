import Gallery from '../../../components/editor/gallery';
import {SiteHeader} from '@/components/landing/site-header';
export const metadata = {title:'Example gallery'};
export default function Page() {
  return <div className="ms-studio-layout">
    <SiteHeader section="studio"/>
    <main className="ms-studio"><Gallery/></main>
  </div>;
}
