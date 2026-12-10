export interface LocalSessionUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: true;
}

type ProjectsChangedListener = () => void;

let inMemoryToken: string | null = null;
let inMemoryUser: LocalSessionUser | null = null;
const projectsChangedListeners = new Set<ProjectsChangedListener>();

export function setLocalAuthSession(token: string | null, user: LocalSessionUser | null): void {
  inMemoryToken = token;
  inMemoryUser = user;
}

export function clearLocalAuthSession(): void {
  inMemoryToken = null;
  inMemoryUser = null;
}

export function getLocalSessionToken(): string | null {
  return inMemoryToken;
}

export function getLocalSessionUser(): LocalSessionUser | null {
  return inMemoryUser;
}

export function subscribeLocalProjectsChanged(listener: ProjectsChangedListener): () => void {
  projectsChangedListeners.add(listener);
  return () => {
    projectsChangedListeners.delete(listener);
  };
}

export function notifyLocalProjectsChanged(): void {
  for (const listener of projectsChangedListeners) {
    listener();
  }
}
