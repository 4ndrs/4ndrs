// Build a single atomic GitHub update. A concurrent change to the branch rejects it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { coverFile } from './covers.mjs';

export function changes(env, status, read = readFileSync) {
  const additions = [],
    deletions = [];
  for (const line of status.trimEnd().split('\n')) {
    const [kind, path] = line.split('\t');
    const name = path?.startsWith('profile/generated/') ? path.slice('profile/generated/'.length) : '';
    if (
      !['README.md', 'anime.md', 'characters.md'].includes(path) &&
      !coverFile.test(name) &&
      !/^(tokyo|breakdown|fuji|anime|cast|series-page|character-page|open-anime|open-characters|(?:tracks|series|names)-\d+)\.svg$/.test(
        name,
      )
    )
      throw Error('Unexpected profile file');
    if (kind === 'D') deletions.push({ path });
    else if (kind === 'A' || kind === 'M') additions.push({ path, contents: read(path).toString('base64') });
    else throw Error('Unexpected profile change');
  }
  const input = {
    branch: { repositoryNameWithOwner: env.GITHUB_REPOSITORY, branchName: env.GITHUB_REF_NAME },
    expectedHeadOid: env.GITHUB_SHA,
    message: { headline: 'chore: refresh music and AniList favorites' },
    fileChanges: { additions, deletions },
  };
  return {
    query:
      'mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }',
    variables: { input },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const status = execFileSync('git', ['diff', '--cached', '--name-status', '--no-renames'], {
    encoding: 'utf8',
  });
  process.stdout.write(JSON.stringify(changes(process.env, status)));
}
