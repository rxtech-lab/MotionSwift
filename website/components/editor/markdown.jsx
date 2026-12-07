'use client';
import {memo} from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const plugins=[remarkGfm];
const components={
  a({node,...props}) {return <a {...props} target="_blank" rel="noreferrer noopener"/>;},
  table({node,...props}) {return <div className="ms-md-table"><table {...props}/></div>;},
  img() {return null;},
};

function AssistantMarkdown({text,className='ms-answer'}) {
  return <div className={className+' ms-md'}><Markdown remarkPlugins={plugins} components={components}>{text}</Markdown></div>;
}
export default memo(AssistantMarkdown);
