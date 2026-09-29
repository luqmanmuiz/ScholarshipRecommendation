import { PGlite } from "@electric-sql/pglite";
import * as crypto from "crypto";
import {
  RuleNodeSchema,
  RuleGroupSchema,
  ScholarshipVersionSchema,
  ResultDetailsSchema,
  RuleGroup,
} from "../types.ts";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    console.error(`❌ FAILED: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

async function runPostgresIntegritySuite() {
  console.log("\n=======================================================");
  console.log("   PHASE 2: REAL POSTGRESQL ENGINE INTEGRITY SUITE");
  console.log("=======================================================\n");

  const pg = new PGlite();

  // 1. Initialize Tables with exact DDL and Constraints
  console.log("--- 1. Provisioning PostgreSQL Tables with DDL & Invariants ---");
  await pg.exec(`
    CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      role TEXT DEFAULT 'user' NOT NULL
    );

    CREATE TABLE student_profiles (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      nationality TEXT DEFAULT 'Malaysian' NOT NULL,
      state_of_origin TEXT,
      age INT,
      household_monthly_income DOUBLE PRECISION DEFAULT 0 NOT NULL,
      household_size INT DEFAULT 1 NOT NULL,
      number_of_dependents INT DEFAULT 0,
      CONSTRAINT chk_household_income_non_negative CHECK (household_monthly_income >= 0),
      CONSTRAINT chk_household_size_positive CHECK (household_size >= 1),
      CONSTRAINT chk_profile_age_range CHECK (age IS NULL OR (age >= 10 AND age <= 100)),
      CONSTRAINT chk_dependents_non_negative CHECK (number_of_dependents IS NULL OR number_of_dependents >= 0)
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
      CONSTRAINT chk_study_year_positive CHECK (study_year IS NULL OR study_year >= 1),
      CONSTRAINT chk_study_sem_positive CHECK (study_semester IS NULL OR study_semester >= 1)
    );

    -- PARTIAL UNIQUE INDEX: Enforces max 1 'enrolled' record per profile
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
      rule_tree JSONB NOT NULL,
      audit JSONB NOT NULL,
      CONSTRAINT uq_version_id_scholarship_id UNIQUE (id, scholarship_id)
    );

    -- COMPOSITE FOREIGN KEY: Enforces published version MUST belong to the SAME scholarship ID!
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
      expires_at TIMESTAMP NOT NULL
    );
  `);
  console.log("✅ PASSED: Real PostgreSQL Schema & Constraints created successfully.");

  // 2. Test Partial Unique Index in Real PostgreSQL
  console.log("\n--- 2. Testing Partial Unique Index (Max 1 Enrolled) in PostgreSQL ---");
  await pg.query(`
    INSERT INTO student_profiles (id, nationality, household_monthly_income, household_size)
    VALUES (1, 'Malaysian', 5000, 4);
  `);

  // Insert 2 completed educations -> Should succeed
  await pg.query(`
    INSERT INTO education_records (profile_id, level, status, field_category, result_type)
    VALUES 
      (1, 'SPM', 'completed', 'general', 'SPM_GRADES'),
      (1, 'DIPLOMA', 'completed', 'computing_technology', 'CGPA');
  `);
  console.log("✅ PASSED: Inserted multiple completed education records for profile 1");

  // Insert 1st enrolled education -> Should succeed
  await pg.query(`
    INSERT INTO education_records (profile_id, level, status, field_category, result_type)
    VALUES (1, 'DEGREE', 'enrolled', 'computing_technology', 'CGPA');
  `);
  console.log("✅ PASSED: Inserted 1st enrolled education record for profile 1");

  // Insert 2nd enrolled education -> MUST THROW UNIQUE VIOLATION IN POSTGRESQL!
  let pgUniqueViolationThrown = false;
  try {
    await pg.query(`
      INSERT INTO education_records (profile_id, level, status, field_category, result_type)
      VALUES (1, 'MASTER', 'enrolled', 'computing_technology', 'CGPA');
    `);
  } catch (err: unknown) {
    if (err instanceof Error) {
      pgUniqueViolationThrown = true;
      assertEquals(
        err.message.includes("uq_single_enrolled_education") || err.message.includes("unique"),
        true,
        "PostgreSQL engine rejected 2nd enrolled record with unique violation"
      );
    }
  }
  assertEquals(pgUniqueViolationThrown, true, "Cannot create 2 enrolled educations in PostgreSQL");

  // 3. Test Database CHECK Constraints in Real PostgreSQL
  console.log("\n--- 3. Testing Database CHECK Constraints in PostgreSQL ---");

  let incomeCheckThrown = false;
  try {
    await pg.query(`
      INSERT INTO student_profiles (nationality, household_monthly_income, household_size)
      VALUES ('Malaysian', -500, 4);
    `);
  } catch (err: unknown) {
    if (err instanceof Error) {
      incomeCheckThrown = true;
      assertEquals(
        err.message.includes("chk_household_income_non_negative") || err.message.includes("check"),
        true,
        "PostgreSQL rejected negative household income"
      );
    }
  }
  assertEquals(incomeCheckThrown, true, "Negative income rejected by DB CHECK constraint");

  let sizeCheckThrown = false;
  try {
    await pg.query(`
      INSERT INTO student_profiles (nationality, household_monthly_income, household_size)
      VALUES ('Malaysian', 5000, 0);
    `);
  } catch (err: unknown) {
    if (err instanceof Error) {
      sizeCheckThrown = true;
      assertEquals(
        err.message.includes("chk_household_size_positive") || err.message.includes("check"),
        true,
        "PostgreSQL rejected household size = 0"
      );
    }
  }
  assertEquals(sizeCheckThrown, true, "Zero household size rejected by DB CHECK constraint");

  // 4. Test Composite Foreign Key (Same-Scholarship Invariant) in Real PostgreSQL
  console.log("\n--- 4. Testing Published Version Same-Scholarship Invariant in PostgreSQL ---");

  // Create Scholarship 1 & 2
  await pg.query(`
    INSERT INTO scholarships (id, title, source_url)
    VALUES 
      (10, 'Yayasan Khazanah', 'https://khazanah.org/apply'),
      (20, 'Petronas Education Sponsorship', 'https://petronas.com/apply');
  `);

  // Create Version 101 for Scholarship 10, and Version 201 for Scholarship 20
  await pg.query(`
    INSERT INTO scholarship_versions (id, scholarship_id, version_number, rule_tree, audit)
    VALUES 
      (101, 10, 1, '{"id":"k1","kind":"GROUP","logicalOperator":"ALL_OF","children":[]}'::jsonb, '{"extractedBy":"admin","extractionTimestamp":"2026-01-01"}'::jsonb),
      (201, 20, 1, '{"id":"p1","kind":"GROUP","logicalOperator":"ALL_OF","children":[]}'::jsonb, '{"extractedBy":"admin","extractionTimestamp":"2026-01-01"}'::jsonb);
  `);

  // Set Scholarship 10 published version to 101 -> MUST SUCCEED
  await pg.query(`
    UPDATE scholarships 
    SET current_published_version_id = 101 
    WHERE id = 10;
  `);
  console.log("✅ PASSED: Published pointer points to version 101 for scholarship 10");

  // Attempt to set Scholarship 10 published version to 201 (which belongs to Scholarship 20) -> MUST FAIL IN POSTGRESQL!
  let mismatchedFkThrown = false;
  try {
    await pg.query(`
      UPDATE scholarships 
      SET current_published_version_id = 201 
      WHERE id = 10;
    `);
  } catch (err: unknown) {
    if (err instanceof Error) {
      mismatchedFkThrown = true;
      assertEquals(
        err.message.includes("fk_scholarship_same_parent_version") || err.message.includes("foreign key"),
        true,
        "PostgreSQL composite FK rejected published version from unrelated scholarship"
      );
    }
  }
  assertEquals(mismatchedFkThrown, true, "Mismatched scholarship published version rejected by PostgreSQL FK");

  // 5. Test Real Cryptographic Session Token & SHA-256 Hashing
  console.log("\n--- 5. Testing Cryptographic Guest Session Tokens & SHA-256 Verification ---");

  const rawToken = crypto.randomBytes(32).toString("hex"); // 64-char high-entropy secret
  const computedHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const sessionId = "sess_" + crypto.randomUUID();

  // Save to DB
  await pg.query(`
    INSERT INTO guest_sessions (session_id, token_hash, profile_id, expires_at)
    VALUES ('${sessionId}', '${computedHash}', 1, NOW() + INTERVAL '30 days');
  `);

  // Verify lookup with raw token
  const testHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const lookupRes = await pg.query<{ profile_id: number }>(`
    SELECT profile_id FROM guest_sessions WHERE token_hash = '${testHash}' AND expires_at > NOW();
  `);
  assertEquals(lookupRes.rows.length, 1, "Session successfully authenticated with valid raw token");
  assertEquals(lookupRes.rows[0].profile_id, 1, "Authenticated profile ID matches 1");

  // Verify lookup with tampered/invalid token
  const tamperedToken = rawToken.slice(0, -2) + "ff";
  const tamperedHash = crypto.createHash("sha256").update(tamperedToken).digest("hex");
  const failedLookup = await pg.query(`
    SELECT profile_id FROM guest_sessions WHERE token_hash = '${tamperedHash}' AND expires_at > NOW();
  `);
  assertEquals(failedLookup.rows.length, 0, "Tampered token correctly rejected (0 rows found)");

  // 6. Test Actual Zod Schema Parsing on Stored Rule Trees
  console.log("\n--- 6. Testing Real Zod Parsing of Rule Trees (Valid & Invalid Cases) ---");

  const validAst: RuleGroup = {
    id: "g1",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      {
        id: "r1",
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
        title: "Income <= 8k",
      },
    ],
  };

  // Real Zod parse of valid AST
  const parsedGroup = RuleGroupSchema.parse(validAst);
  assertEquals(parsedGroup.logicalOperator, "ALL_OF", "Valid RuleGroup parsed successfully via Zod");

  // Invalid AST: Negative income expectation or invalid operator must throw in Zod
  const invalidAst = {
    id: "g2",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      {
        id: "r2",
        kind: "RULE",
        selector: {
          domain: "financial",
          attribute: "householdMonthlyIncome",
        },
        valueType: "number",
        operator: "INVALID_OPERATOR", // Invalid operator
        expectedValue: "not-a-number", // Type mismatch
        requirementType: "mandatory",
        evaluationMode: "deterministic",
        title: "Corrupted Rule",
      },
    ],
  };

  let zodErrorThrown = false;
  try {
    RuleGroupSchema.parse(invalidAst);
  } catch (err: unknown) {
    zodErrorThrown = true;
  }
  assertEquals(zodErrorThrown, true, "Corrupted rule tree correctly rejected by Zod parser");

  console.log("\n=======================================================");
  console.log("🎉 ALL REAL POSTGRESQL & CRYPTO INTEGRITY TESTS PASSED 100%!");
  console.log("=======================================================\n");
}

runPostgresIntegritySuite().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
