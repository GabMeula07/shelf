import type {
  ClassifiedCourse,
  CourseCard,
  CourseTree,
  LessonPlayback,
  PeerRef
} from '../../shared/types'
import { CatalogRepository } from '../modules/catalog'
import { Learning, ProgressRepository } from '../modules/learning'
import type { Db } from '../platform/db/database'
import { Settings } from '../platform/settings'

// Thin facade over the modules until consumers talk to them directly.
export class LibraryStore {
  private readonly settings: Settings
  private readonly catalog: CatalogRepository
  private readonly learning: Learning

  constructor(db: Db) {
    this.settings = new Settings(db)
    this.catalog = new CatalogRepository(db)
    this.learning = new Learning(this.catalog, new ProgressRepository(db))
  }

  saveImportedCourse(
    peer: PeerRef,
    title: string,
    c: ClassifiedCourse,
    lastMessageId: number
  ): string {
    return this.catalog.saveImportedCourse(peer, title, c, lastMessageId)
  }

  findCourseByPeer(peer: PeerRef): string | null {
    return this.catalog.findCourseByPeer(peer)
  }

  listCourses(): CourseCard[] {
    return this.learning.listCourses()
  }

  getCourseTree(courseId: string): CourseTree {
    return this.learning.getCourseTree(courseId)
  }

  getLessonPlayback(lessonId: string): LessonPlayback {
    return this.learning.getLessonPlayback(lessonId)
  }

  saveProgress(lessonId: string, positionSec: number, durationSec: number): { completed: boolean } {
    return this.learning.saveProgress(lessonId, positionSec, durationSec)
  }

  setCompleted(lessonId: string, completed: boolean): void {
    this.learning.setCompleted(lessonId, completed)
  }

  setCourseSpeed(courseId: string, speed: number): void {
    this.learning.setCourseSpeed(courseId, speed)
  }

  getSetting(key: string): string | null {
    return this.settings.get(key)
  }

  setSetting(key: string, value: string): void {
    this.settings.set(key, value)
  }
}
