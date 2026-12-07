import { openDatabase } from './db';
import { Repository } from './repository';

let repository: Repository | undefined;

/** Eine Datenbankverbindung je Tab; wird erst beim ersten Zugriff geöffnet. */
export function getRepository(): Repository {
  repository ??= new Repository(openDatabase());
  return repository;
}
