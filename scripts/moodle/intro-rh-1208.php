<?php
// 12-8-26 — Jennifer's 12/4 email "More adjustments needed to Intro to RH course".
//
// Course 90 "An Introduction to Recovery Housing" (qy7671, NAADAC) combines the
// standalone Recovery Kentucky course (107) and the NARR Levels course (21).
//
//  1. The first lesson (page cm 246) carried the course title. Rename it to the
//     standalone lesson's own title (read from course 107 page cm 479).
//  2. The 2024 Recovery Center Outcome Study (cm 774) belongs to the Recovery
//     Kentucky lesson: move it to sit right after page 246, ahead of the NARR
//     Levels lesson. The site sidebar groups handouts under the lesson above
//     them (components/course/CourseView.tsx groupModules).
//  3. Anything done in either standalone course counts in course 90. The NARR
//     Levels pairs were mirrored on 12-2; this adds the Recovery Kentucky pairs
//     (lesson 479<->246, Outcome Study 107<->774) to local_fgiembed
//     mirror_groups, and credits what learners have already done.
//     Course 107's Outcome Study had no completion tracking, so nothing could
//     mirror from it: completion-on-view is switched on there. It is NOT added
//     to course 107's certificate requirements.
//
// Usage (DRY RUN unless --apply is given):
//   sudo -u daemon /opt/bitnami/php/bin/php /tmp/intro-rh-1208.php [--apply]
// Idempotent.
define('CLI_SCRIPT', true);
require('/opt/bitnami/moodle/config.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->libdir . '/completionlib.php');

$APPLY = in_array('--apply', $argv ?? []);
$T = $APPLY ? '' : '[dry] ';

const C_RK = 107, C_INTRO = 90;
const CM_PAGE107 = 479;
const CM_PAGE90 = 246, CM_RCOS90 = 774, CM_SCORM90 = 962, CM_STD90 = 311, CM_SOCIAL90 = 963;
const N_RCOS = '2024 Recovery Center Outcome Study (RCOS 10-Year Trend Findings at a Glance)';

\core\session\manager::set_user(get_admin());

function cm_of(int $cmid, int $courseid, string $modname): stdClass {
    global $DB;
    $cm = $DB->get_record_sql(
        "SELECT cm.*, m.name AS modname FROM {course_modules} cm JOIN {modules} m ON m.id = cm.module
          WHERE cm.id = ? AND cm.course = ? AND cm.deletioninprogress = 0", [$cmid, $courseid]);
    if (!$cm || $cm->modname !== $modname) { cli_error("cm $cmid is not a $modname in course $courseid — stop and look"); }
    return $cm;
}

function done_users(int $cmid): array {
    global $DB;
    return $DB->get_fieldset_select('course_modules_completion', 'userid', 'coursemoduleid = ? AND completionstate IN (1, 2)', [$cmid]);
}

function credit(string $why, array $users, array $cmids): void {
    global $APPLY, $T;
    $users = array_values(array_unique(array_map('intval', $users)));
    if (!$APPLY) { mtrace("{$T}$why: " . count($users) . ' learner(s) would be checked'); return; }
    $n = 0;
    foreach ($users as $u) { foreach ($cmids as $c) { if (\local_fgiembed\observer::complete((int) $c, $u)) { $n++; } } }
    mtrace("$why: " . count($users) . " learner(s), $n completion(s) written");
}

if (!class_exists('\local_fgiembed\observer')) { cli_error('local_fgiembed 1.4.0 (observer) is not deployed — stop'); }

// ---- sanity: every cm is what we think it is ---------------------------------
$page107 = cm_of(CM_PAGE107, C_RK, 'page');
$page90 = cm_of(CM_PAGE90, C_INTRO, 'page');
cm_of(CM_RCOS90, C_INTRO, 'resource');
cm_of(CM_SCORM90, C_INTRO, 'scorm');
cm_of(CM_STD90, C_INTRO, 'resource');
cm_of(CM_SOCIAL90, C_INTRO, 'resource');
$rcos107id = (int) $DB->get_field_sql(
    "SELECT cm.id FROM {course_modules} cm JOIN {modules} m ON m.id = cm.module JOIN {resource} r ON r.id = cm.instance
      WHERE cm.course = ? AND m.name = 'resource' AND r.name = ? AND cm.deletioninprogress = 0", [C_RK, N_RCOS], IGNORE_MULTIPLE);
if (!$rcos107id) { cli_error('Outcome Study document not found in course ' . C_RK); }
$rcos107 = cm_of($rcos107id, C_RK, 'resource');
mtrace("course 107: lesson page cm " . CM_PAGE107 . ", Outcome Study cm $rcos107id");

// ---- 1. rename the first lesson ----------------------------------------------
$target = $DB->get_field('page', 'name', ['id' => $page107->instance], MUST_EXIST);
$now = $DB->get_field('page', 'name', ['id' => $page90->instance], MUST_EXIST);
if ($now === $target) {
    mtrace("cm " . CM_PAGE90 . " already named '$target'");
} else {
    mtrace("{$T}cm " . CM_PAGE90 . ": rename '$now' -> '$target'");
    if ($APPLY) { $DB->update_record('page', (object) ['id' => $page90->instance, 'name' => $target, 'timemodified' => time()]); }
}

// ---- 2. Outcome Study under the Recovery Kentucky lesson -----------------------
$s0 = $DB->get_record('course_sections', ['course' => C_INTRO, 'section' => 0], '*', MUST_EXIST);
$seq = array_values(array_filter(array_map('intval', explode(',', $s0->sequence))));
$lead = [CM_PAGE90, CM_RCOS90, CM_SCORM90, CM_STD90, CM_SOCIAL90];
if (array_diff($lead, $seq)) { cli_error('course 90: expected modules are not all in section 0 — stop and look'); }
$first = min(array_map(fn($id) => array_search($id, $seq, true), $lead));
$before = array_slice(array_values(array_diff(array_slice($seq, 0, $first), $lead)), 0);   // e.g. the forum
$after = array_values(array_diff(array_slice($seq, $first), $lead));                       // quiz, evaluation, certificate
$final = array_merge($before, $lead, $after);
if ($final === $seq) {
    mtrace('course 90: order already correct (' . implode(',', $seq) . ')');
} else {
    mtrace("{$T}course 90: order " . implode(',', $seq) . ' -> ' . implode(',', $final));
    if ($APPLY) { $DB->set_field('course_sections', 'sequence', implode(',', $final), ['id' => $s0->id]); }
}

// ---- 3a. course 107 Outcome Study: track completion on view --------------------
if ((int) $rcos107->completion === COMPLETION_TRACKING_AUTOMATIC && (int) $rcos107->completionview === 1) {
    mtrace("cm $rcos107id already completes on view");
} else {
    mtrace("{$T}cm $rcos107id (course 107 Outcome Study): completion on view switched on (not added to the 107 certificate requirements)");
    if ($APPLY) { $DB->update_record('course_modules', (object) ['id' => $rcos107id, 'completion' => COMPLETION_TRACKING_AUTOMATIC, 'completionview' => 1]); }
}

if ($APPLY) {
    rebuild_course_cache(C_RK, true);
    rebuild_course_cache(C_INTRO, true);
}

// ---- 3b. mirror from now on ----------------------------------------------------
$groups = \local_fgiembed\observer::groups();
$add = [[CM_PAGE107, CM_PAGE90], [$rcos107id, CM_RCOS90]];
foreach ($add as $g) {
    $have = false;
    foreach ($groups as $x) { if (!array_diff($g, $x)) { $have = true; } }
    if (!$have) { $groups[] = $g; }
}
$cfg = implode(';', array_map(fn($g) => implode(',', $g), $groups));
$was = (string) get_config('local_fgiembed', 'mirror_groups');
mtrace(($cfg === $was ? '' : $T) . "mirror_groups: '$was'" . ($cfg === $was ? ' (unchanged)' : " -> '$cfg'"));
if ($APPLY && $cfg !== $was) { set_config('mirror_groups', $cfg, 'local_fgiembed'); }

// ---- 3c. credit what learners have already done --------------------------------
// Outcome Study already opened in course 107 before completion was tracked there.
$viewers = $DB->get_fieldset_sql(
    "SELECT DISTINCT userid FROM {logstore_standard_log}
      WHERE component = 'mod_resource' AND action = 'viewed' AND target = 'course_module' AND contextinstanceid = ? AND contextlevel = ?",
    [$rcos107id, CONTEXT_MODULE]);
credit("course 107 Outcome Study (cm $rcos107id) already opened", $viewers, [$rcos107id]);

// Both directions across the two courses.
foreach ($add as $g) {
    $users = [];
    foreach ($g as $cmid) { $users = array_merge($users, done_users((int) $cmid)); }
    if (!$APPLY && (int) $g[0] === $rcos107id) { $users = array_merge($users, $viewers); }
    credit('shared item ' . implode('<->', $g), $users, $g);
}

if ($APPLY) {
    rebuild_course_cache(C_RK, true);
    rebuild_course_cache(C_INTRO, true);
}
mtrace($APPLY ? 'done' : 'dry run only — nothing was changed. Re-run with --apply.');
