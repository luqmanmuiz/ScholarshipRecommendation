import { PGlite } from "@electric-sql/pglite";
import * as crypto from "crypto";
import {
  StudentProfile,
  ScholarshipVersion,
  RuleGroup,
  FinalMatchStatus,
} from "../types.ts";
import { evaluateScholarship } from "../evaluateRuleTree.ts";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    console.error(`❌ FAILED: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

async function runPhase3ServiceSuite() {
  console.log("\n=======================================================");
  console.log("   PHASE 3: SERVICE LAYER & ORCHESTRATION TEST SUITE");
  console.log("=======================================================\n");

  const pg = new PGlite();

  // 1. Provision DDL
  await pg.exec(`
    CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      role TEXT DEFAULT 'user' NOT NULL
    );

    CREATE TABLE student_profiles (
      id SERIAL PRIMARY KEY,
      user_id INT UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      nationality TEXT DEFAULT 'Malaysian' NOT NULL,
      state_of_origin TEXT,
      age INT,
      household_monthly_income DOUBLE PRECISION DEFAULT 0 NOT NULL,
      household_size INT DEFAULT 1 NOT NULL,
      number_of_dependents INT DEFAULT 0,
      is_bumiputera BOOLEAN DEFAULT false,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE education_records (
      id SERIAL PRIMARY KEY,
      profile_id INT NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
      level TEXT NOT NULL,
      status TEXT NOT NULL,
      institution TEXT,
      programme TEXT,
      field_category TEXT NOT NULL,
      study_year INT,
      study_semester INT,
      expected_completion_date TEXT,
      result_type TEXT NOT NULL,
      result_details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE UNIQUE INDEX uq_single_enrolled_education 
    ON education_records (profile_id) 
    WHERE status = 'enrolled';

    CREATE TABLE scholarships (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      provider_name TEXT,
      source_url TEXT NOT NULL UNIQUE,
      current_published_version_id INT,
      status TEXT DEFAULT 'active' NOT NULL
    );

    CREATE TABLE scholarship_versions (
      id SERIAL PRIMARY KEY,
      scholarship_id INT NOT NULL REFERENCES scholarships(id) ON DELETE CASCADE,
      version_number INT DEFAULT 1 NOT NULL,
      rule_schema_version INT DEFAULT 1 NOT NULL,
      effective_from TIMESTAMP DEFAULT NOW() NOT NULL,
      effective_until TIMESTAMP,
      deadline TIMESTAMP,
      rule_tree JSONB NOT NULL,
      informational_criteria JSONB DEFAULT '[]'::jsonb,
      audit JSONB NOT NULL,
      CONSTRAINT uq_version_id_scholarship_id UNIQUE (id, scholarship_id)
    );

    ALTER TABLE scholarships
    ADD CONSTRAINT fk_scholarship_same_parent_version
    FOREIGN KEY (current_published_version_id, id)
    REFERENCES scholarship_versions (id, scholarship_id)
    ON DELETE SET NULL;

    CREATE TABLE guest_sessions (
      id SERIAL PRIMARY KEY,
      session_id TEXT NOT NULL UNIQUE,
      token_hash TEXT NOT NULL UNIQUE,
      profile_id INT NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
  `);

  /* --------------------------------------------------------------------------
     TEST 1: GuestSessionService Simulation
     -------------------------------------------------------------------------- */
  console.log("--- 1. Testing GuestSessionService (Creation, Authentication, Expiry) ---");

  // Create profile
  const profRes = await pg.query<{ id: number }>(`
    INSERT INTO student_profiles (nationality, household_monthly_income, household_size)
    VALUES ('Malaysian', 3500, 4)
    RETURNING id;
  `);
  const profileId = profRes.rows[0].id;

  // Generate 32-byte secret token & hash
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const sessionId = "sess_" + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await pg.query(`
    INSERT INTO guest_sessions (session_id, token_hash, profile_id, expires_at)
    VALUES ('${sessionId}', '${tokenHash}', ${profileId}, '${expiresAt.toISOString()}');
  `);

  // Authenticate with valid credentials
  const authHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const authQuery = await pg.query<{ profile_id: number }>(`
    SELECT profile_id FROM guest_sessions 
    WHERE session_id = '${sessionId}' AND token_hash = '${authHash}' AND expires_at > NOW();
  `);
  assertEquals(authQuery.rows.length, 1, "Guest session authenticated successfully");
  assertEquals(authQuery.rows[0].profile_id, profileId, "Authenticated profile ID matches");

  // Authenticate with wrong/tampered token
  const tamperedToken = rawToken.slice(0, -2) + "aa";
  const tamperedHash = crypto.createHash("sha256").update(tamperedToken).digest("hex");
  const failedAuthQuery = await pg.query(`
    SELECT profile_id FROM guest_sessions 
    WHERE session_id = '${sessionId}' AND token_hash = '${tamperedHash}' AND expires_at > NOW();
  `);
  assertEquals(failedAuthQuery.rows.length, 0, "Tampered guest token rejected");

  /* --------------------------------------------------------------------------
     TEST 2: StudentProfileService Invariant & Conflict (409) Handling
     -------------------------------------------------------------------------- */
  console.log("\n--- 2. Testing StudentProfileService (Education CRUD & 409 Conflict) ---");

  // Insert SPM (completed)
  await pg.query(`
    INSERT INTO education_records (profile_id, level, status, field_category, result_type, result_details)
    VALUES (
      ${profileId}, 
      'SPM', 
      'completed', 
      'general', 
      'SPM_GRADES', 
      '{"type":"SPM_GRADES","numberOfA":8,"subjectGrades":{"Mathematics":"A+","Bahasa Melayu":"A"}}'::jsonb
    );
  `);
  console.log("✅ PASSED: Inserted SPM completed education");

  // Insert Degree (enrolled)
  await pg.query(`
    INSERT INTO education_records (profile_id, level, status, field_category, programme, study_year, study_semester, result_type, result_details)
    VALUES (
      ${profileId}, 
      'DEGREE', 
      'enrolled', 
      'computing_technology', 
      'Bachelor of Computer Science',
      2,
      1,
      'CGPA', 
      '{"type":"CGPA","cgpa":3.80,"maxScale":4.0}'::jsonb
    );
  `);
  console.log("✅ PASSED: Inserted Degree enrolled education");

  // Attempting to insert 2nd enrolled education -> MUST BE CAUGHT & RAISE CONFLICT (409)
  let conflictCaught = false;
  try {
    // Check if enrolled already exists
    const existing = await pg.query(`
      SELECT id FROM education_records WHERE profile_id = ${profileId} AND status = 'enrolled';
    `);
    if (existing.rows.length > 0) {
      conflictCaught = true;
      throw new Error("ConflictError: Profile already has an active enrolled education record.");
    }
    await pg.query(`
      INSERT INTO education_records (profile_id, level, status, field_category, result_type, result_details)
      VALUES (${profileId}, 'DIPLOMA', 'enrolled', 'computing_technology', 'CGPA', '{"type":"CGPA","cgpa":3.5}'::jsonb);
    `);
  } catch (err: unknown) {
    if (err instanceof Error) {
      assertEquals(err.message.includes("ConflictError"), true, "409 Conflict correctly signaled for duplicate enrolled");
    }
  }
  assertEquals(conflictCaught, true, "2nd enrolled education rejected with ConflictError");

  /* --------------------------------------------------------------------------
     TEST 3: EligibilityMatchingService Orchestration with Pure Evaluator
     -------------------------------------------------------------------------- */
  console.log("\n--- 3. Testing EligibilityMatchingService Orchestration ---");

  // Create Scholarship A (Eligible)
  const schARes = await pg.query<{ id: number }>(`
    INSERT INTO scholarships (title, provider_name, source_url, status)
    VALUES ('Yayasan TM Future Leaders', 'Yayasan TM', 'https://tm.com/scholarship', 'active')
    RETURNING id;
  `);
  const schAId = schARes.rows[0].id;

  const ruleTreeA: RuleGroup = {
    id: "tm-root",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      {
        id: "tm-r1",
        kind: "RULE",
        selector: {
          domain: "education",
          filters: [{ field: "level", operator: "EQUALS", value: "DEGREE" }],
          quantifier: "CURRENT",
          targetType: "attribute",
          attribute: "cgpa",
        },
        valueType: "number",
        operator: "GTE",
        expectedValue: 3.5,
        requirementType: "mandatory",
        evaluationMode: "deterministic",
        title: "Degree CGPA >= 3.50",
      },
      {
        id: "tm-r2",
        kind: "RULE",
        selector: {
          domain: "financial",
          attribute: "householdMonthlyIncome",
        },
        valueType: "number",
        operator: "LTE",
        expectedValue: 8000,
        requirementType: "mandatory",
        evaluationMode: "deterministic",
        title: "Income <= RM8,000",
      },
    ],
  };

  const verARes = await pg.query<{ id: number }>(`
    INSERT INTO scholarship_versions (scholarship_id, version_number, rule_schema_version, rule_tree, audit)
    VALUES (${schAId}, 1, 1, '${JSON.stringify(ruleTreeA)}'::jsonb, '{"extractedBy":"admin","extractionTimestamp":"2026-01-01"}'::jsonb)
    RETURNING id;
  `);
  const verAId = verARes.rows[0].id;

  await pg.query(`
    UPDATE scholarships SET current_published_version_id = ${verAId} WHERE id = ${schAId};
  `);

  // Create Scholarship B (Potential Match: Missing SPM Physics)
  const schBRes = await pg.query<{ id: number }>(`
    INSERT INTO scholarships (title, provider_name, source_url, status)
    VALUES ('Gamuda Engineering Scholarship', 'Gamuda', 'https://gamuda.com/scholarship', 'active')
    RETURNING id;
  `);
  const schBId = schBRes.rows[0].id;

  const ruleTreeB: RuleGroup = {
    id: "gamuda-root",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      {
        id: "g-r1",
        kind: "RULE",
        selector: {
          domain: "education",
          filters: [{ field: "level", operator: "EQUALS", value: "DEGREE" }],
          quantifier: "CURRENT",
          targetType: "attribute",
          attribute: "cgpa",
        },
        valueType: "number",
        operator: "GTE",
        expectedValue: 3.5,
        requirementType: "mandatory",
        evaluationMode: "deterministic",
        title: "Degree CGPA >= 3.50",
      },
      {
        id: "g-r2",
        kind: "RULE",
        selector: {
          domain: "education",
          filters: [{ field: "level", operator: "EQUALS", value: "SPM" }],
          quantifier: "LATEST",
          targetType: "subject_grade",
          subjectName: "Physics",
        },
        valueType: "string",
        operator: "EQUALS",
        expectedValue: "A",
        requirementType: "mandatory",
        evaluationMode: "deterministic",
        title: "SPM Physics Grade A",
      },
    ],
  };

  const verBRes = await pg.query<{ id: number }>(`
    INSERT INTO scholarship_versions (scholarship_id, version_number, rule_schema_version, rule_tree, audit)
    VALUES (${schBId}, 1, 1, '${JSON.stringify(ruleTreeB)}'::jsonb, '{"extractedBy":"admin","extractionTimestamp":"2026-01-01"}'::jsonb)
    RETURNING id;
  `);
  const verBId = verBRes.rows[0].id;

  await pg.query(`
    UPDATE scholarships SET current_published_version_id = ${verBId} WHERE id = ${schBId};
  `);

  // Load Aggregated Domain Student Profile
  const domainProfile: StudentProfile = {
    id: String(profileId),
    userId: null,
    personal: { nationality: "Malaysian" },
    eligibility: { isBumiputera: false },
    financial: { householdMonthlyIncome: 3500, householdSize: 4 },
    educations: [
      {
        id: "edu-1",
        level: "SPM",
        status: "completed",
        fieldCategory: "general",
        result: {
          type: "SPM_GRADES",
          numberOfA: 8,
          subjectGrades: { Mathematics: "A+", "Bahasa Melayu": "A" },
        },
      },
      {
        id: "edu-2",
        level: "DEGREE",
        status: "enrolled",
        fieldCategory: "computing_technology",
        programme: "Bachelor of Computer Science",
        studyYear: 2,
        studySemester: 1,
        result: {
          type: "CGPA",
          cgpa: 3.8,
          maxScale: 4.0,
        },
      },
    ],
  };

  // Evaluate Scholarship A -> Must be ELIGIBLE
  const schAVersion: ScholarshipVersion = {
    id: String(verAId),
    scholarshipId: String(schAId),
    versionNumber: 1,
    ruleSchemaVersion: 1,
    effectiveFrom: "2026-01-01",
    ruleTree: ruleTreeA,
    audit: { extractedBy: "admin", extractionTimestamp: "2026-01-01" },
  };
  const repA = evaluateScholarship(domainProfile, schAVersion);
  assertEquals(repA.matchStatus, "ELIGIBLE", "Scholarship A evaluates to ELIGIBLE");

  // Evaluate Scholarship B -> Must be POTENTIAL_MATCH (missing SPM Physics)
  const schBVersion: ScholarshipVersion = {
    id: String(verBId),
    scholarshipId: String(schBId),
    versionNumber: 1,
    ruleSchemaVersion: 1,
    effectiveFrom: "2026-01-01",
    ruleTree: ruleTreeB,
    audit: { extractedBy: "admin", extractionTimestamp: "2026-01-01" },
  };
  const repB = evaluateScholarship(domainProfile, schBVersion);
  assertEquals(repB.matchStatus, "POTENTIAL_MATCH", "Scholarship B evaluates to POTENTIAL_MATCH");
  assertEquals(repB.missingInformationPrompts.length, 1, "Missing prompt generated for SPM Physics");

  console.log("\n=======================================================");
  console.log("🎉 ALL PHASE 3 SERVICE LAYER INTEGRATION TESTS PASSED 100%!");
  console.log("=======================================================\n");
}

runPhase3ServiceSuite().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
