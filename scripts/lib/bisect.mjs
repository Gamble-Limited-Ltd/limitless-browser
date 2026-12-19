// TS-11: pick commits for scripts/bisect.mjs. `commits` is oldest first and ends at the known-bad commit.
// isBad(commit) -> true when the speed row fails there. Returns the first bad commit and the commits probed.
export async function bisect(commits, isBad) {
  let lo = 0, hi = commits.length - 1; // invariant: commits[hi] is bad, everything before lo is good
  const probed = [];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    probed.push(commits[mid]);
    if (await isBad(commits[mid])) hi = mid; else lo = mid + 1;
  }
  return { culprit: commits[hi], probed };
}

export const maxProbes = (n) => (n <= 1 ? 0 : Math.ceil(Math.log2(n)));
