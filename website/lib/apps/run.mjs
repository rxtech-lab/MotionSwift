import {githubUsername,githubYear,initialAnswers,validValue} from './definition.mjs';

export const createRun = definition => ({
  step:0,answers:initialAnswers(definition),results:{},request:null,error:'',
});

export function lookupInputs(step,answers) {
  if (!step.lookup) return null;
  const username = githubUsername(answers[step.lookup.username]);
  return {username,year:step.lookup.year ? githubYear(answers[step.lookup.year]) : null};
}

export function changeAnswer(definition,run,id,value) {
  if (run.answers[id] === value) return run;
  const answers = {...run.answers,[id]:value};
  const profile = definition.steps.find(step => step.lookup?.type === 'github-profile')?.lookup;
  const year = definition.steps.find(step => step.lookup?.type === 'github-year')?.lookup;
  const results = {...run.results};
  if (profile?.username === id) {
    delete results.profile;
    delete results.activity;
  }
  if (year?.year === id) delete results.activity;
  return {...run,answers,results,request:null,error:''};
}

export function readyForPreview(definition,run) {
  return definition.steps.every(step => {
    if (!step.lookup) return true;
    const {username,year} = lookupInputs(step,run.answers);
    if (!username || !run.results.profile || run.results.profile.requestedUsername !== username) return false;
    return step.lookup.type === 'github-profile' ||
      !!run.results.activity && run.results.activity.username === username && run.results.activity.year === year;
  });
}

export function validateStep(step,answers) {
  const invalid = step.fields.find(field => !validValue(field,answers[field.id]));
  if (invalid) return 'Check '+invalid.label+'.';
  const lookup = lookupInputs(step,answers);
  if (lookup && !lookup.username) return 'Enter a valid GitHub username.';
  if (step.lookup?.year && !lookup.year) return 'Enter a year from 2008 through '+new Date().getUTCFullYear()+'.';
  return '';
}

export function completeLookup(definition,run,expected,response) {
  const step = definition.steps[run.step];
  const input = lookupInputs(step,run.answers);
  if (run.request?.id !== expected.id || step.id !== expected.step ||
      input?.username !== expected.username || input?.year !== expected.year ||
      response.requestId !== expected.id || response.username !== expected.username || response.year !== expected.year) return run;
  if (response.error) return {...run,request:null,error:response.error};
  if (!response.result) return {...run,request:null,error:'GitHub lookup returned an incomplete result. Try again.'};
  const results = {...run.results};
  if (step.lookup.type === 'github-profile') results.profile = {...response.result,requestedUsername:expected.username};
  else results.activity = {...response.result,username:expected.username,year:expected.year};
  return {...run,results,step:run.step+1,request:null,error:''};
}
