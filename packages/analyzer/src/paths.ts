/** Why a path inside a repository cannot be used, or null. */
export function pathProblem(path: string): string | null {
  if (path.length === 0 || path.length > 400) return 'the path is empty or too long';
  if (path.includes('\0') || path.includes('\\')) return 'the path has characters that are not allowed';
  if (/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(path)) return 'the path has control characters';
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) return 'the path is absolute';
  if (path.split('/').some((part) => part === '..' || part === '.' || part === '')) return 'the path leaves its folder';
  if (path.split('/').some((part) => part.toLowerCase() === '.git')) return 'the path points into git data';
  return null;
}

export const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.');

/** Joins a relative import onto the folder of a file. Null when it leaves the repository. */
export function joinPath(folder: string, relative: string): string | null {
  const parts = folder === '.' ? [] : folder.split('/');
  for (const part of relative.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}
