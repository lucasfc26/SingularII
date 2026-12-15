/* ------------------------------------------------------------------
   Domain types. Mirror the contract a future REST/GraphQL API would
   return, so services can swap mocks for HTTP calls without touching UI.
------------------------------------------------------------------- */

export type ID = string;
export type ISODate = string;

export type PublishStatus = 'draft' | 'published' | 'scheduled';

export type Role = 'superadmin' | 'admin' | 'editor' | 'colaborador' | 'leitor';
export type AccountStatus = 'active' | 'pending' | 'suspended';

export interface Category {
  id: ID;
  slug: string;
  name: string;
  description: string;
  hue: string; // css color used for accents
}

export interface Topic {
  id: ID;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  cover: string;
  visual: TopicVisualKind;
  keyFigure: { label: string; value: string };
  /** @deprecated legacy hint — use layout */
  span?: 'wide' | 'tall' | 'normal';
  /** Grid placement on /explorar (6-column grid on desktop). */
  layout?: TopicLayout;
  /** Display order (ascending). */
  position?: number;
  /** Also shown in the "Exploração temática" block of the home page. */
  showOnHome?: boolean;
}

/** Width in a 6-column grid: 2 = 1/3, 3 = 1/2, 4 = 2/3, 6 = full row. */
export type TopicColSpan = 2 | 3 | 4 | 6;
export interface TopicLayout {
  colSpan: TopicColSpan;
  /** 1 = normal height, 2 = tall (takes two rows). */
  rowSpan: 1 | 2;
}

/** Difficulty level tag (Ensino médio, Graduação, Pós-graduação…). */
export interface Level {
  id: ID;
  slug: string;
  name: string;
  color: string;
  description?: string;
  position: number;
}

/** Fields shared by content items that belong to an author account. */
export interface Owned {
  /** User id of who created the item — editors only manage their own. */
  createdById?: ID;
  /** Difficulty levels (Level ids). */
  levels?: ID[];
  /** Comments on this item (also needs the global switch in Configurações). Default true. */
  allowComments?: boolean;
}

export type TopicVisualKind =
  | 'pendulum'
  | 'wave'
  | 'spacetime'
  | 'star'
  | 'cosmos'
  | 'telescope'
  | 'particles'
  | 'blackhole'
  | 'darkmatter'
  | 'darkenergy';

/**
 * Author (articles/news) or speaker (events): a platform account marked with the
 * categories Autor/Palestrante in Usuários. id = the account id.
 */
export interface Author {
  id: ID;
  /** Old address of the author page (/perfis/<slug>) */
  slug?: string;
  handle?: string;
  tag?: string;
  name: string;
  role: string;
  affiliation: string;
  bio: string;
  hue: string;
  avatar?: string;
  /** Login e-mail of a profile-only account (only visible to the team). */
  email?: string;
  isAuthor?: boolean;
  isSpeaker?: boolean;
  /** Account without a password, created as a profile only (team only). */
  profileOnly?: boolean;
  links?: { label: string; url: string }[];
  /** Same as id (the account). */
  userId?: ID;
  createdById?: ID;
}

/* ---------- Rich content blocks ---------- */
export type Block =
  | { id: ID; type: 'heading'; level: 2 | 3; text: string }
  | { id: ID; type: 'paragraph'; html: string }
  | { id: ID; type: 'list'; ordered: boolean; items: string[] }
  | { id: ID; type: 'quote'; text: string; cite?: string }
  | { id: ID; type: 'image'; src: string; caption?: string; credit?: string }
  | { id: ID; type: 'video'; src: string; poster?: string; caption?: string }
  | { id: ID; type: 'formula'; tex: string; caption?: string }
  | { id: ID; type: 'chart'; title: string; unit?: string; data: { label: string; value: number }[] }
  | { id: ID; type: 'callout'; title?: string; text: string };

export type BlockType = Block['type'];

/** A downloadable file attached to an article, news item or event. */
export interface Attachment {
  id: ID;
  name: string;
  url: string; // remote URL or data: URL
  mime?: string;
  size?: number; // bytes
  description?: string;
}

export interface ExternalLink {
  id: ID;
  label: string;
  url: string;
}

/** Institution that organizes or supports events. */
export interface Supporter {
  id: ID;
  name: string;
  description: string;
  logo: string;
  url: string;
  createdAt: ISODate;
}

export interface Reference {
  id: ID;
  authors: string;
  title: string;
  source: string;
  year: number;
  url?: string;
}

export interface Article extends Owned {
  id: ID;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  cover: string;
  categoryId: ID;
  topics: string[]; // topic slugs
  tags: string[];
  authorId: ID;
  publishedAt: ISODate;
  updatedAt: ISODate;
  readingTime: number;
  featured: boolean;
  /** Order inside the home carousel (lower first). */
  featuredOrder?: number;
  views: number;
  series?: { id: ID; title: string; part: number; total: number };
  status: PublishStatus;
  scheduledFor?: ISODate;
  content: Block[];
  references: Reference[];
  attachments?: Attachment[];
}

export interface NewsItem extends Owned {
  id: ID;
  slug: string;
  title: string;
  excerpt: string;
  cover: string;
  categoryId: ID;
  topics: string[];
  authorId: ID;
  publishedAt: ISODate;
  readingTime: number;
  highlight: boolean;
  views: number;
  source: { name: string; url: string };
  status: PublishStatus;
  scheduledFor?: ISODate;
  body: Block[];
  attachments?: Attachment[];
}

export type EventType =
  | 'palestra'
  | 'congresso'
  | 'workshop'
  | 'observacao'
  | 'live'
  | 'seminario'
  | 'encontro'
  | 'lancamento';

export type Modality = 'presencial' | 'online' | 'hibrido';
/** `soon`: registrations open later (registrationOpensAt in the future). */
export type EventStatus = 'soon' | 'open' | 'closed' | 'full' | 'completed';

export interface Speaker {
  id: ID;
  /** Public profile of the speaker (required). Name/affiliation are copied from it. */
  profileId?: ID;
  name: string;
  role: string;
  affiliation: string;
  hue: string;
}

export interface ScheduleItem {
  id: ID;
  /** Day of the item (YYYY-MM-DD) in events that last more than one day; empty = first day. */
  date?: string;
  time: string; // HH:mm
  title: string;
  /** Shown when the item is opened on the event page. */
  description?: string;
  speakerId?: ID;
}

/** News, notice or link posted inside an event. */
export interface EventUpdate {
  id: ID;
  title: string;
  body?: string;
  url?: string;
  linkLabel?: string;
  createdAt: ISODate;
}

export type CommitteeRole = 'coordinator' | 'vice' | 'member';

/** Member of the organizing committee: a platform account. */
export interface CommitteeMember {
  id: ID;
  userId: ID;
  role: CommitteeRole;
  /** Copied from the account when saved (shown even before the people list loads). */
  name: string;
}

/** Committee member as shown on the event page (fresh name and photo of the account). */
export interface CommitteePerson extends CommitteeMember {
  hue: string;
  avatar?: string;
  handle?: string;
  tag?: string;
}

/** One person who watched an event in the Ao Vivo room (organizers' view). */
export interface LiveAttendanceRow {
  userId: ID;
  name: string;
  email: string;
  hue: string;
  avatar?: string;
  seconds: number;
  firstSeenAt: ISODate;
  lastSeenAt: ISODate;
  checkins: LiveCheckin[];
  /** attendance confirmed on the registration (certificate) */
  attended: boolean;
}

export interface LiveCheckin { at: ISODate; /** opening of the check-in it belongs to */ round?: ISODate; itemId?: ID; label?: string }

export interface EventItem extends Owned {
  id: ID;
  views?: number;
  slug: string;
  title: string;
  /** Plain text of the short description (cards, search, e-mails); kept in sync with summaryBlocks. */
  summary: string;
  /** Plain text of the detailed description; kept in sync with descriptionBlocks. */
  description: string;
  /** Short/detailed descriptions written in the block editor (headings, lists, images…). */
  summaryBlocks?: Block[];
  descriptionBlocks?: Block[];
  cover: string;
  type: EventType;
  modality: Modality;
  startsAt: ISODate;
  endsAt: ISODate;
  location?: { venue: string; address: string; city: string };
  streamUrl?: string | null;
  /** The stream link is only given to registered people (see /ao-vivo) */
  streamPrivate?: boolean;
  /** Video links (YouTube, Vimeo or files) shown with an inline player */
  videos?: string[];
  /** Ao Vivo: who can watch — anyone, or only registered people */
  liveVisibility?: 'public' | 'registered';
  /** Ao Vivo: show the certificate code/QR to registered participants */
  liveCertificateOpen?: boolean;
  /** Ao Vivo: chat of the room, opened by the event's team or speakers */
  liveChatOpen?: boolean;
  organizer: { name: string; about: string; contact: string };
  capacity: number;
  registeredCount: number;
  /** registrations open at this moment (empty = already open) */
  registrationOpensAt?: ISODate;
  registrationDeadline?: ISODate;
  statusOverride?: EventStatus; // admin can force a status
  speakers: Speaker[];
  schedule: ScheduleItem[];
  topics: string[];
  tags: string[];
  featured?: boolean;
  attachments?: Attachment[];
  links?: ExternalLink[];
  organizers?: ID[]; // supporter ids — Realização
  supporters?: ID[]; // supporter ids — Apoio
  /** Workload printed on certificates, in hours. */
  workloadHours?: number;
  /** Certificates can be claimed by registered participants. */
  certificateEnabled?: boolean;
  /** Code (also encoded in the QR) participants type to claim the certificate. */
  certificateCode?: string;
  /** Only participants marked as present can claim. */
  certificateRequiresAttendance?: boolean;
  /** News, notices and links posted inside the event. */
  updates?: EventUpdate[];
  /** Organizing committee: coordinator, vice-coordinator and members (platform accounts). */
  committee?: CommitteeMember[];
  /** Ao Vivo: watching at least this share of the event (%) confirms attendance; empty = off. */
  liveAttendancePercent?: number | null;
  /** Ao Vivo: viewers can click "Confirmar presença" next to the chat. */
  liveCheckinOpen?: boolean;
  /** When the check-in was last opened (one check-in per person per opening; set by the server). */
  liveCheckinOpenedAt?: ISODate | null;
  /** Ao Vivo: people without a registration who reach the attendance get one automatically. */
  liveAutoRegister?: boolean;
}

export interface Certificate {
  id: ID;
  /** Public code printed on the certificate, used to verify authenticity. */
  verificationCode: string;
  eventId: ID;
  registrationId: ID;
  userId?: ID;
  participantName: string;
  participantEmail: string;
  eventTitle: string;
  speakers: string[];
  hours: number;
  eventStartsAt: ISODate;
  eventEndsAt: ISODate;
  issuedAt: ISODate;
  issuedBy: 'code' | 'staff' | 'course';
  /** course: eventId/eventTitle/speakers hold the course, its title and instructors; the dates are enrollment → completion */
  kind?: 'event' | 'course';
}

export type MediaCategory =
  | 'fotografias'
  | 'telescopios'
  | 'galaxias'
  | 'nebulosas'
  | 'planetas'
  | 'simulacoes'
  | 'documentarios'
  | 'educativos'
  | 'documentos';

/** Where a media item appeared on the site (so readers can find it again). */
export interface MediaSource {
  type: 'artigo' | 'notícia' | 'evento';
  title: string;
  to: string;
}

export interface MediaItem extends Pick<Owned, 'createdById'> {
  id: ID;
  title: string;
  description: string;
  category: MediaCategory;
  kind: 'image' | 'video' | 'file';
  src: string;
  thumb: string;
  credit: string;
  aspect: number; // width / height, for masonry
  duration?: string;
  createdAt: ISODate;
  topics: string[];
  fileName?: string;
  mime?: string;
  size?: number;
  sources?: MediaSource[];
  /** true when generated from an article/news/event (edit it at the source). */
  derived?: boolean;
}

export interface User {
  id: ID;
  name: string;
  email: string;
  role: Role;
  status: AccountStatus;
  createdAt: ISODate;
  lastSeenAt: ISODate;
  location?: string;
  bio?: string;
  interests: string[];
  newsletter: boolean;
  hue: string;
  /** Profile photo (small data: URL or https URL). */
  avatar?: string;
  /** When the e-mail address was confirmed (absent = not confirmed yet). */
  emailVerifiedAt?: ISODate;
  /** Panel features granted to the role (sent by the server for the signed-in person). */
  permissions?: string[];
  /** Public profile: /perfil/<handle>#<tag> */
  handle?: string;
  tag?: string;
  /** Função shown on the public profile */
  position?: string;
  /** Instituição */
  affiliation?: string;
  /** E-mail shown on the public profile (not the login e-mail) */
  contactEmail?: string;
  links?: { label: string; url: string }[];
  /** Categories: listed as author (articles/news) and/or speaker (events) */
  isAuthor?: boolean;
  isSpeaker?: boolean;
  /** Old address of the author page (/perfis/<slug>) */
  slug?: string;
  /** Account created as a profile only (no password: nobody signs in) */
  profileOnly?: boolean;
  createdById?: ID;
}

/** Public profile of a platform account (what anyone may see). */
export interface PublicPerson {
  id: ID;
  name: string;
  handle: string;
  tag: string;
  hue: string;
  avatar?: string;
  position?: string;
  affiliation?: string;
  contactEmail?: string;
  bio?: string;
  location?: string;
  links: { label: string; url: string }[];
  memberSince: ISODate;
  staff?: boolean;
  isAuthor?: boolean;
  isSpeaker?: boolean;
}

/** Who a link to a profile needs. */
export interface PersonRef { name?: string; handle?: string; tag?: string }

export interface Registration {
  id: ID;
  eventId: ID;
  userId?: ID;
  name: string;
  email: string;
  createdAt: ISODate;
  status: 'confirmed' | 'interested' | 'cancelled';
  attended?: boolean;
  code: string;
}

export interface Subscriber {
  id: ID;
  email: string;
  createdAt: ISODate;
  unsubscribedAt?: ISODate;
  unsubscribeToken?: string;
}

/** `live` = chat of the Ao Vivo room (separate from the event page comments) */
export type CommentTarget = 'article' | 'news' | 'event' | 'live';

export interface CommentItem {
  id: ID;
  body: string;
  createdAt: ISODate;
  user: { id: ID; name: string; hue: string; avatar?: string; handle?: string; tag?: string };
  canDelete?: boolean;
  /** The author can change the text */
  canEdit?: boolean;
  /** Pinned to the top by the event's team or moderators */
  pinned?: boolean;
  /** When the text was last edited */
  editedAt?: ISODate | null;
  /** Top-level comment of the thread when this is a reply */
  parentId?: ID | null;
  reactions?: { heart: number; like: number };
  /** Reactions of the signed-in person */
  mine?: ReactionKind[];
  replies?: CommentItem[];
}

export type ReactionKind = 'heart' | 'like';

/** Demo mode only: one reaction of one person to one comment. */
export interface StoredReaction { id: ID; commentId: ID; userId: ID; kind: ReactionKind; createdAt: ISODate }

/** In-site notification (the bell). */
export interface AppNotification {
  id: ID;
  userId: ID;
  kind: 'comment_reply' | 'opportunity_application' | 'opportunity_status' | 'course_exam' | 'course_result';
  title: string;
  body: string;
  link: string;
  actorId?: ID | null;
  readAt?: ISODate | null;
  createdAt: ISODate;
}

/** Custom text of the "Agora" ticker on the news page. */
export interface TickerItem {
  id: ID;
  text: string;
  url?: string | null;
  active: boolean;
  position: number;
  startsAt?: ISODate | null;
  endsAt?: ISODate | null;
  createdAt?: ISODate;
}

/** Comment as stored (demo mode) / as listed in moderation. */
export interface StoredComment {
  id: ID;
  targetType: CommentTarget;
  targetId: ID;
  userId: ID;
  body: string;
  status: 'visible' | 'hidden';
  createdAt: ISODate;
  parentId?: ID | null;
  pinned?: boolean;
  editedAt?: ISODate | null;
  user?: { id: ID; name: string; email?: string; hue: string; avatar?: string };
  target?: { title: string; slug: string } | null;
}

export interface NewsletterCampaign {
  id: ID;
  subject: string;
  intro: string;
  items: { kind: CommentTarget; id: ID }[];
  status: 'draft' | 'sending' | 'sent' | 'failed';
  recipients: number;
  sentCount: number;
  failedCount: number;
  sentAt?: ISODate;
  createdAt: ISODate;
  createdById?: ID;
}

export interface PlatformSettings {
  id: 'settings';
  name: string;
  tagline: string;
  contactEmail: string;
  /** Addresses shown on the contact page and footer (configurable). */
  editorialEmail?: string;
  eventsEmail?: string;
  pressEmail?: string;
  privacyEmail?: string;
  maintenanceMessage?: string;
  defaultTheme: 'dark' | 'light';
  registrationsEnabled: boolean;
  newsletterEnabled: boolean;
  commentsEnabled: boolean;
  maintenanceMode: boolean;
  /** "Agora" ticker: also show the latest news besides the custom texts */
  tickerShowNews?: boolean;
  /** Main pages of the site (superadmin only). Off: gone from the menu and home, and the page answers 404. */
  articlesEnabled?: boolean;
  newsEnabled?: boolean;
  eventsEnabled?: boolean;
  liveEnabled?: boolean;
  opportunitiesEnabled?: boolean;
  coursesEnabled?: boolean;
}

/* ---------- Vagas (opportunities) ---------- */
export type OpportunityKind = 'estagio' | 'bolsa' | 'projeto' | 'iniciacao_cientifica' | 'monitoria' | 'outro';
export type OpportunityLevel = 'ensino_medio' | 'graduacao' | 'mestrado' | 'doutorado' | 'pos_doutorado';
export type OpportunityStatus = 'draft' | 'open' | 'closed';
export type OpportunityModality = 'presencial' | 'remoto' | 'hibrido';

export interface Opportunity {
  id: ID;
  slug: string;
  title: string;
  kind: OpportunityKind;
  summary: string;
  description: string;
  /** Group, laboratory or department offering it */
  organization: string;
  /** Academic levels sought */
  levels: OpportunityLevel[];
  tags: string[];
  modality: OpportunityModality;
  location: string;
  stipend: string;
  workload: string;
  vacancies?: number | null;
  deadline?: ISODate | null;
  /** Link to the call (edital) */
  externalUrl?: string | null;
  /** Question shown to the applicant above the message box */
  applicationPrompt: string;
  status: OpportunityStatus;
  createdById?: ID;
  createdAt: ISODate;
  updatedAt: ISODate;
  /* computed by the service/API */
  accepting?: boolean;
  responsible?: { id: ID; name: string; hue: string; avatar?: string; handle?: string; tag?: string; position?: string; affiliation?: string };
  /** only for whoever manages it */
  applicationsCount?: number;
  canManage?: boolean;
}

export type ApplicationStatus = 'pending' | 'reviewing' | 'accepted' | 'rejected' | 'withdrawn';
export interface OpportunityApplication {
  id: ID;
  opportunityId: ID;
  userId: ID;
  name: string;
  email: string;
  message: string;
  status: ApplicationStatus;
  createdAt: ISODate;
  updatedAt: ISODate;
  /** the applicant's account (list of a vacancy's applications) */
  user?: { id: ID; name: string; hue: string; avatar?: string; handle?: string; tag?: string; position?: string; affiliation?: string; email?: string };
  /** the vacancy (my applications) */
  opportunity?: Pick<Opportunity, 'id' | 'slug' | 'title' | 'kind' | 'status' | 'deadline' | 'organization'>;
}

/* ---------- Cursos ---------- */
export type CourseStatus = 'draft' | 'published' | 'closed';

export interface CourseLesson {
  id: ID;
  title: string;
  /** Text of the lesson (paragraphs separated by blank lines) */
  content: string;
  /** YouTube (or Vimeo) links played inside the lesson */
  videos: string[];
  /** Minimum time on the lesson before it counts as watched */
  minutes: number;
  /** Contents hidden until the person enrolls */
  locked?: boolean;
}

export type ExamQuestion =
  | { id: ID; kind: 'choice'; prompt: string; options: string[]; /** only for whoever manages the course */ correct?: number; points: number }
  | { id: ID; kind: 'text'; prompt: string; /** expected answer, for the grader only */ guidance?: string; points: number };

export interface LessonProgress {
  seconds: number;
  completedAt?: ISODate | null;
}

export type EnrollmentStatus = 'active' | 'completed' | 'withdrawn';
export interface CourseEnrollment {
  id: ID;
  courseId: ID;
  userId: ID;
  name: string;
  email: string;
  progress: Record<ID, LessonProgress>;
  status: EnrollmentStatus;
  completedAt?: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  /* lists */
  course?: Pick<Course, 'id' | 'slug' | 'title' | 'cover' | 'status'>;
  lessonsDone?: number;
  lessonsTotal?: number;
  certificate?: { id: ID; verificationCode: string } | null;
  attempts?: ExamAttempt[];
  user?: { id: ID; name: string; hue: string; avatar?: string; handle?: string; tag?: string; email?: string; affiliation?: string };
}

export type AttemptStatus = 'pending' | 'passed' | 'failed';
export interface ExamAttempt {
  id: ID;
  courseId: ID;
  enrollmentId: ID;
  userId: ID;
  /** option index (multiple choice) or text */
  answers: Record<ID, number | string>;
  /** points awarded per question */
  grades: Record<ID, number>;
  /** 0-100, null while written answers wait for grading */
  score: number | null;
  status: AttemptStatus;
  feedback: string;
  submittedAt: ISODate;
  reviewedAt?: ISODate | null;
  reviewedById?: ID | null;
}

export interface Course {
  id: ID;
  slug: string;
  title: string;
  summary: string;
  description: string;
  cover: string;
  tags: string[];
  /** Names printed on the certificate */
  instructors: string[];
  /** Certificate workload; empty = lessons' minimum time */
  workloadHours?: number | null;
  /** Minimum exam score (0-100) */
  passingScore: number;
  certificateEnabled: boolean;
  status: CourseStatus;
  lessons: CourseLesson[];
  exam: ExamQuestion[];
  createdById?: ID;
  createdAt: ISODate;
  updatedAt: ISODate;
  /* computed by the service/API */
  examCount?: number;
  hours?: number;
  totalMinutes?: number;
  responsible?: { id: ID; name: string; hue: string; avatar?: string; handle?: string; tag?: string; position?: string; affiliation?: string };
  canManage?: boolean;
  enrolledCount?: number;
  /** the signed-in person's enrollment (course page) */
  me?: { enrollment: CourseEnrollment; attempts: ExamAttempt[]; certificate: { id: ID; verificationCode: string } | null } | null;
}

/* ---------- Query helpers ---------- */
export interface ListParams {
  q?: string;
  categoryId?: string;
  topic?: string;
  tag?: string;
  status?: PublishStatus | 'all';
  sort?: 'recent' | 'oldest' | 'popular';
  page?: number;
  pageSize?: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

/** Demo mode only: watch time of one person in one live room. */
export interface StoredLiveWatch { id: ID; eventId: ID; userId: ID; seconds: number; firstSeenAt: ISODate; lastSeenAt: ISODate; checkins: LiveCheckin[] }
