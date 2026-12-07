import 'server-only';
import highlight from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import swift from 'highlight.js/lib/languages/swift';
import xml from 'highlight.js/lib/languages/xml';

highlight.registerLanguage('javascript', javascript);
highlight.registerLanguage('json', json);
highlight.registerLanguage('swift', swift);
highlight.registerLanguage('xml', xml);

export function CodeBlock({file, language, source}) {
  const html = highlight.highlight(source, {language}).value;
  return <pre tabIndex={0} aria-label={file} className="max-h-[34rem] overflow-auto p-5 font-mono text-[13px] leading-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
    <code className={'landing-code language-' + language} dangerouslySetInnerHTML={{__html: html}}/>
  </pre>;
}
