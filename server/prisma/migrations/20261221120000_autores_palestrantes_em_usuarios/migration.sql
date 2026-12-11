-- Authors and speakers become platform accounts (Usuários) with the categories
-- "Autor" / "Palestrante". Profiles already linked to an account (or with the
-- same e-mail) are merged into it; the others become profile-only accounts
-- (no password: nobody can sign in until someone resets it by e-mail).

ALTER TABLE "User"
  ADD COLUMN "isAuthor" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isSpeaker" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "slug" TEXT,
  ADD COLUMN "createdById" TEXT;
CREATE UNIQUE INDEX "User_slug_key" ON "User"("slug");

-- author profile -> account
CREATE TEMP TABLE author_map ON COMMIT DROP AS
SELECT a."id" AS author_id,
  COALESCE(
    (SELECT u."id" FROM "User" u WHERE u."id" = a."userId"),
    (SELECT u."id" FROM "User" u WHERE NULLIF(trim(a."email"), '') IS NOT NULL AND lower(u."email") = lower(trim(a."email")) ORDER BY u."createdAt" LIMIT 1)
  ) AS user_id
FROM "Author" a;

-- profiles without an account: new account with the same id (content keeps pointing to it)
INSERT INTO "User" ("id", "name", "email", "passwordHash", "role", "status", "createdAt", "lastSeenAt", "interests", "newsletter",
                    "bio", "hue", "avatar", "position", "affiliation", "links", "slug", "createdById")
SELECT a."id", a."name",
  CASE WHEN x.rn = 1 AND NULLIF(trim(a."email"), '') IS NOT NULL THEN lower(trim(a."email"))
       ELSE 'perfil-' || a."slug" || '@sem-conta.invalid' END,
  '', 'leitor', 'active', now(), now(), ARRAY[]::TEXT[], false,
  NULLIF(a."bio", ''), a."hue", a."avatar", NULLIF(a."role", ''), NULLIF(a."affiliation", ''), a."links", a."slug", a."createdById"
FROM "Author" a
JOIN author_map m ON m.author_id = a."id" AND m.user_id IS NULL
JOIN (SELECT "id", row_number() OVER (PARTITION BY lower(trim(coalesce("email", "id"))) ORDER BY "id") AS rn FROM "Author") x ON x."id" = a."id";

UPDATE author_map SET user_id = author_id WHERE user_id IS NULL;

-- merged accounts keep their own data and get what is missing from the profile
UPDATE "User" u SET
  "position"    = COALESCE(u."position", NULLIF(a."role", '')),
  "affiliation" = COALESCE(u."affiliation", NULLIF(a."affiliation", '')),
  "bio"         = COALESCE(NULLIF(u."bio", ''), NULLIF(a."bio", '')),
  "avatar"      = COALESCE(u."avatar", a."avatar"),
  "links"       = COALESCE(u."links", a."links"),
  "slug"        = COALESCE(u."slug", a."slug")
FROM "Author" a JOIN author_map m ON m.author_id = a."id"
WHERE u."id" = m.user_id AND m.user_id <> a."id"
  AND NOT EXISTS (SELECT 1 FROM "User" o WHERE o."slug" = a."slug");

-- content now points to accounts
UPDATE "Article" t SET "authorId" = m.user_id FROM author_map m WHERE t."authorId" = m.author_id AND m.user_id <> m.author_id;
UPDATE "News" t SET "authorId" = m.user_id FROM author_map m WHERE t."authorId" = m.author_id AND m.user_id <> m.author_id;
UPDATE "Event" e SET "speakers" = (
  SELECT COALESCE(jsonb_agg(
    CASE WHEN m.user_id IS NOT NULL THEN jsonb_set(s, '{profileId}', to_jsonb(m.user_id)) ELSE s END ORDER BY t.ord), '[]'::jsonb)
  FROM jsonb_array_elements(e."speakers") WITH ORDINALITY AS t(s, ord)
  LEFT JOIN author_map m ON m.author_id = s->>'profileId'
)
WHERE jsonb_typeof(e."speakers") = 'array';

-- categories from what each person already does
UPDATE "User" u SET "isAuthor" = true
WHERE EXISTS (SELECT 1 FROM "Article" a WHERE a."authorId" = u."id") OR EXISTS (SELECT 1 FROM "News" n WHERE n."authorId" = u."id");
UPDATE "User" u SET "isSpeaker" = true
WHERE EXISTS (
  SELECT 1 FROM "Event" e, jsonb_array_elements(CASE WHEN jsonb_typeof(e."speakers") = 'array' THEN e."speakers" ELSE '[]'::jsonb END) s
  WHERE s->>'profileId' = u."id"
);
-- profiles not used anywhere yet stay listed as authors
UPDATE "User" u SET "isAuthor" = true FROM author_map m WHERE m.user_id = u."id" AND NOT u."isAuthor" AND NOT u."isSpeaker";

DROP TABLE "Author";
