const projectId = '556e09a7-1c47-498b-aaa4-f01a0e3adf0b';
const blogKwId = '4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded';
const serviceKwId = '55d5f1ea-96dc-477e-ae1b-a56022cab2c8';

async function runAndPoll(kwId, name) {
  console.log(`Starting ${name}...`);
  await fetch(`http://localhost:3000/api/projects/${projectId}/keywords/${kwId}/phase1-4`, { method: 'POST' });
  
  while (true) {
    const res = await fetch(`http://localhost:3000/api/projects/${projectId}/keywords/${kwId}/phase1-4`);
    const data = await res.json();
    const status = data.job?.status;
    console.log(`${name} status: ${status} (${data.job?.progress}%) - ${data.job?.current_section}`);
    if (status === 'awaiting_review' || status === 'completed') {
      const fs = require('fs');
      fs.writeFileSync(`audit-${name}.json`, JSON.stringify(data.job.content_draft, null, 2));
      console.log(`Saved audit-${name}.json`);
      break;
    }
    if (status === 'failed' || status === 'error') {
      console.log(`Failed! ${data.job?.error_message}`);
      break;
    }
    await new Promise(r => setTimeout(r, 5000));
  }
}

async function main() {
  await runAndPoll(blogKwId, 'blog');
  await runAndPoll(serviceKwId, 'service');
}
main();
