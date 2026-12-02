<?php
// 12-2-26 — Jennifer's 11/23 email + her 12/2 answers (docs/CLAUDE.md §6fk).
//
// Course 21  "An Introduction to NARR Levels of Recovery Housing" (jp3063)
//   * add the two handouts from its SharePoint folder as documents
//     (Maximizing Social Model Principles..., NARR Standard V3.0 (2018))
//   * both are required for the certificate (cmid 820)
//   * learners who already hold the certificate keep it (both marked done)
//
// Course 90  "An Introduction to Recovery Housing" (qy7671, NAADAC)
//   * add the NARR Levels SCORM lesson (same package as course 21 cmid 32)
//   * add the Social Model Principles document (NARR Standard is already
//     there as cmid 311)
//   * every lesson and every document is required for the certificate
//     (cmid 878): the two existing documents (311, 774) get completion on view
//   * anyone who completed an item in the other course is credited here, now
//     (backfill below) and from now on (local_fgiembed 1.4.0 mirror_groups)
//
// No uploads: all three files are already in Moodle's file store (the SCORM
// package on cmid 32, the NARR Standard on cmid 311, the Social Model PDF
// inside the cmid 32 package). Each is checked by sha1 against the files Jason
// downloaded from SharePoint on 12-2.
//
// Usage (DRY RUN unless --apply is given):
//   sudo -u daemon /opt/bitnami/php/bin/php /tmp/narr-combine-1202.php [--apply]
// Idempotent: modules are found by name before being added.
define('CLI_SCRIPT', true);
require('/opt/bitnami/moodle/config.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/course/modlib.php');
require_once($CFG->dirroot . '/mod/scorm/lib.php');
require_once($CFG->dirroot . '/mod/scorm/locallib.php');
require_once($CFG->libdir . '/filelib.php');
require_once($CFG->libdir . '/resourcelib.php');
require_once($CFG->libdir . '/completionlib.php');

$APPLY = in_array('--apply', $argv ?? []);
$T = $APPLY ? '' : '[dry] ';

const C_NARR = 21, C_INTRO = 90;
const CM_SCORM21 = 32, CM_CERT21 = 820;
const CM_PAGE90 = 246, CM_RCOS90 = 774, CM_STD90 = 311, CM_QUIZ90 = 248, CM_EVAL90 = 312, CM_CERT90 = 878;
const SHA_ZIP = '779f71a48b7546c6f98fa5c668d6a933131379a3';
const SHA_STD = 'fac72c7a7a9e14e140d571d583793163cebc220a';
const SHA_SOCIAL = '09a7869eb2bda47eda2b1ccd4621405f34d5d700';
const N_SOCIAL = 'Maximizing Social Model Principles in Residential Recovery Settings';
const N_STD = 'NARR Standard V3.0 (2018)';
const N_SCORM = 'An Introduction to NARR Levels of Recovery Housing';
const F_SOCIAL = 'Maximizing-Social-Model-Principles-in-Residential-Recovery-Settings.pdf';
const F_STD = 'NARR_Standard_V.3.0_release_11-2018.pdf';

$admin = get_admin();
\core\session\manager::set_user($admin);
$fs = get_file_storage();
$userctx = context_user::instance($admin->id);

// ---- source files, straight from Moodle's own store -------------------------
function stored(int $cmid, string $component, string $area, string $sha): stored_file {
    global $DB;
    $ctx = context_module::instance($cmid);
    $rec = $DB->get_record_sql(
        "SELECT * FROM {files} WHERE contextid = ? AND component = ? AND filearea = ? AND contenthash = ? AND filename <> '.'",
        [$ctx->id, $component, $area, $sha], IGNORE_MULTIPLE);
    if (!$rec) { cli_error("source file $sha not found on cm $cmid ($component/$area)"); }
    return get_file_storage()->get_file_instance($rec);
}
$srczip = stored(CM_SCORM21, 'mod_scorm', 'package', SHA_ZIP);
$srcstd = stored(CM_STD90, 'mod_resource', 'content', SHA_STD);
$srcsocial = stored(CM_SCORM21, 'mod_scorm', 'content', SHA_SOCIAL);
mtrace("sources OK: package {$srczip->get_filesize()} b, standard {$srcstd->get_filesize()} b, social model {$srcsocial->get_filesize()} b");

function draft_of(stored_file $src, string $filename): int {
    global $userctx;
    $draftid = file_get_unused_draft_itemid();
    get_file_storage()->create_file_from_storedfile([
        'contextid' => $userctx->id, 'component' => 'user', 'filearea' => 'draft',
        'itemid' => $draftid, 'filepath' => '/', 'filename' => $filename,
    ], $src);
    return $draftid;
}

function find_cm(int $courseid, string $modname, string $name): int {
    global $DB;
    return (int) $DB->get_field_sql(
        "SELECT cm.id FROM {course_modules} cm JOIN {modules} m ON m.id = cm.module JOIN {{$modname}} i ON i.id = cm.instance
          WHERE cm.course = ? AND m.name = ? AND i.name = ? AND cm.deletioninprogress = 0",
        [$courseid, $modname, $name], IGNORE_MULTIPLE);
}

function add_document(int $courseid, string $name, stored_file $src, string $filename): int {
    global $DB, $APPLY, $T;
    if ($cmid = find_cm($courseid, 'resource', $name)) { mtrace("course $courseid: document '$name' already present (cm $cmid)"); return $cmid; }
    if (!$APPLY) { mtrace("{$T}course $courseid: would add document '$name' [$filename]"); return 0; }
    $d = new stdClass();
    $d->course = $courseid; $d->modulename = 'resource';
    $d->module = $DB->get_field('modules', 'id', ['name' => 'resource'], MUST_EXIST);
    $d->name = $name; $d->intro = ''; $d->introformat = FORMAT_HTML;
    $d->section = 0; $d->visible = 1; $d->visibleoncoursepage = 1;
    $d->groupmode = 0; $d->groupingid = 0; $d->cmidnumber = '';
    $d->completion = COMPLETION_TRACKING_AUTOMATIC; $d->completionview = 1; $d->completionexpected = 0;
    $d->files = draft_of($src, $filename);
    $d->display = RESOURCELIB_DISPLAY_EMBED;
    $d->printintro = 0; $d->showsize = 0; $d->showtype = 0; $d->showdate = 0;
    $d->filterfiles = 0; $d->popupwidth = 620; $d->popupheight = 450;
    $mi = add_moduleinfo($d, get_course($courseid));
    mtrace("course $courseid: added document '$name' cm {$mi->coursemodule}");
    return (int) $mi->coursemodule;
}

function add_scorm_copy(): int {
    global $DB, $APPLY, $T, $srczip;
    if ($cmid = find_cm(C_INTRO, 'scorm', N_SCORM)) { mtrace('course ' . C_INTRO . ": lesson already present (cm $cmid)"); return $cmid; }
    if (!$APPLY) { mtrace("{$T}course " . C_INTRO . ": would add SCORM lesson '" . N_SCORM . "' (copy of cm " . CM_SCORM21 . ' package and settings)'); return 0; }
    $srccm = $DB->get_record('course_modules', ['id' => CM_SCORM21], '*', MUST_EXIST);
    $d = $DB->get_record('scorm', ['id' => $srccm->instance], '*', MUST_EXIST);   // same settings as the original
    unset($d->id, $d->sha1hash, $d->md5hash, $d->launch, $d->revision);
    $d->course = C_INTRO; $d->modulename = 'scorm';
    $d->module = $DB->get_field('modules', 'id', ['name' => 'scorm'], MUST_EXIST);
    $d->name = N_SCORM; $d->intro = ''; $d->introformat = FORMAT_HTML;
    $d->section = 0; $d->visible = 1; $d->visibleoncoursepage = 1;
    $d->groupmode = 0; $d->groupingid = 0; $d->cmidnumber = '';
    $d->completion = $srccm->completion; $d->completionview = $srccm->completionview; $d->completionexpected = 0;
    $d->scormtype = SCORM_TYPE_LOCAL; $d->timemodified = time();
    $d->packagefile = draft_of($srczip, 'narr-levels-recovery-housing.zip');
    $mi = add_moduleinfo($d, get_course(C_INTRO));
    $scos = $DB->count_records('scorm_scoes', ['scorm' => $mi->instance, 'scormtype' => 'sco']);
    mtrace('course ' . C_INTRO . ": added SCORM lesson cm {$mi->coursemodule} (instance {$mi->instance}, $scos SCO)");
    if (!$scos) { cli_error('SCORM package did not parse — stop and look'); }
    return (int) $mi->coursemodule;
}

/** Put $new right after $after in section 0, in the order given. */
function place(int $courseid, array $order): void {
    global $DB, $APPLY, $T;
    $s0 = $DB->get_record('course_sections', ['course' => $courseid, 'section' => 0], '*', MUST_EXIST);
    $seq = array_values(array_filter(array_map('intval', explode(',', $s0->sequence))));
    $order = array_values(array_filter($order));
    $rest = array_values(array_diff($seq, $order));       // anything not named keeps its place at the end
    $missing = array_diff($order, $seq);
    if ($missing && $APPLY) { cli_error("course $courseid: cm " . implode(',', $missing) . ' not in section 0'); }
    $final = array_merge($order, $rest);
    mtrace("{$T}course $courseid: order " . implode(',', $final));
    if ($APPLY) { $DB->set_field('course_sections', 'sequence', implode(',', $final), ['id' => $s0->id]); }
}

function gate(int $certcm, array $required): void {
    global $DB, $APPLY, $T;
    $required = array_values(array_filter($required));
    $conds = array_map(fn($id) => ['type' => 'completion', 'cm' => (int) $id, 'e' => 1], $required);
    $av = json_encode(['op' => '&', 'c' => $conds, 'showc' => array_fill(0, count($conds), true)]);
    mtrace("{$T}certificate cm $certcm requires " . count($conds) . ' items: ' . implode(',', $required));
    if ($APPLY) { $DB->set_field('course_modules', 'availability', $av, ['id' => $certcm]); }
}

function done_users(int $cmid): array {
    global $DB;
    return $cmid ? $DB->get_fieldset_select('course_modules_completion', 'userid', 'coursemoduleid = ? AND completionstate IN (1, 2)', [$cmid]) : [];
}

/** Override-complete. Uses the plugin helper when 1.4.0 is deployed, else core. */
function mark(int $cmid, int $userid): bool {
    [$course, $cm] = get_course_and_cm_from_cmid($cmid);
    $completion = new completion_info($course);
    $state = (int) $completion->get_data($cm, false, $userid)->completionstate;
    if ($state === COMPLETION_COMPLETE || $state === COMPLETION_COMPLETE_PASS) { return false; }
    $completion->update_state($cm, COMPLETION_COMPLETE, $userid, true);
    return true;
}

function credit(string $why, array $users, array $cmids): void {
    global $APPLY, $T;
    $users = array_values(array_unique(array_map('intval', $users)));
    $cmids = array_values(array_filter($cmids));
    if (!$APPLY) { mtrace("{$T}$why: " . count($users) . ' learner(s) would be credited'); return; }
    $n = 0;
    foreach ($users as $u) { foreach ($cmids as $c) { if (mark($c, $u)) { $n++; } } }
    mtrace("$why: " . count($users) . " learner(s), $n completion(s) written");
}

// ---- course 21 --------------------------------------------------------------
$social21 = add_document(C_NARR, N_SOCIAL, $srcsocial, F_SOCIAL);
$std21 = add_document(C_NARR, N_STD, $srcstd, F_STD);
place(C_NARR, [CM_SCORM21, $social21, $std21]);
$cert21 = $DB->get_record('course_modules', ['id' => CM_CERT21, 'course' => C_NARR], '*', MUST_EXIST);
$eval21 = find_cm(C_NARR, 'feedback', 'Course Evaluation');
gate(CM_CERT21, [CM_SCORM21, $social21, $std21, $eval21]);

// ---- course 90 --------------------------------------------------------------
$scorm90 = add_scorm_copy();
$social90 = add_document(C_INTRO, N_SOCIAL, $srcsocial, F_SOCIAL);
foreach ([CM_STD90, CM_RCOS90] as $cmid) {
    $cm = $DB->get_record('course_modules', ['id' => $cmid, 'course' => C_INTRO], '*', MUST_EXIST);
    if ((int) $cm->completion === COMPLETION_TRACKING_AUTOMATIC && (int) $cm->completionview === 1) { mtrace("cm $cmid already completes on view"); continue; }
    mtrace("{$T}cm $cmid: completion on view switched on");
    if ($APPLY) { $DB->update_record('course_modules', (object) ['id' => $cmid, 'completion' => COMPLETION_TRACKING_AUTOMATIC, 'completionview' => 1]); }
}
$first90 = (int) $DB->get_field_sql(
    "SELECT cm.id FROM {course_modules} cm JOIN {modules} m ON m.id = cm.module WHERE cm.course = ? AND m.name = 'forum' ORDER BY cm.id", [C_INTRO], IGNORE_MULTIPLE);
// forum, lesson page, NARR Levels lesson, the three documents, then quiz / evaluation / certificate as they are.
place(C_INTRO, [$first90, CM_PAGE90, $scorm90, CM_RCOS90, CM_STD90, $social90]);
gate(CM_CERT90, [CM_PAGE90, $scorm90, CM_RCOS90, CM_STD90, $social90, CM_QUIZ90, CM_EVAL90]);

if ($APPLY) {
    rebuild_course_cache(C_NARR, true);
    rebuild_course_cache(C_INTRO, true);
}

// ---- mirroring from now on (local_fgiembed 1.4.0) ---------------------------
$groups = [[CM_SCORM21, $scorm90], [$std21, CM_STD90], [$social21, $social90]];
$cfg = implode(';', array_map(fn($g) => implode(',', $g), $groups));
mtrace("{$T}mirror_groups = $cfg");
if ($APPLY) {
    set_config('mirror_groups', $cfg, 'local_fgiembed');
    if (!class_exists('\local_fgiembed\observer')) { mtrace('!! local_fgiembed 1.4.0 is NOT deployed — future completions will not mirror until it is'); }
}

// ---- credit what learners have already done ---------------------------------
// 1. Certificate already issued in course 21: they earned it under the old
//    requirements, so the two new documents do not lock it again.
$holders = $DB->get_fieldset_select('customcert_issues', 'userid', 'customcertid = ?', [$cert21->instance]);
credit('course 21 certificate holders -> the two new documents', $holders, [$social21, $std21]);

// 2. Documents already opened in course 90 before completion was tracked.
foreach ([CM_STD90, CM_RCOS90] as $cmid) {
    $viewers = $DB->get_fieldset_sql(
        "SELECT DISTINCT userid FROM {logstore_standard_log}
          WHERE component = 'mod_resource' AND action = 'viewed' AND target = 'course_module' AND contextinstanceid = ? AND contextlevel = ?",
        [$cmid, CONTEXT_MODULE]);
    credit("course 90 cm $cmid already opened", $viewers, [$cmid]);
}

// 3. Both directions across the two courses.
foreach ($groups as $g) {
    $users = [];
    foreach ($g as $cmid) { $users = array_merge($users, done_users((int) $cmid)); }
    credit('shared item ' . implode('<->', $g), $users, $g);
}

if ($APPLY) {
    rebuild_course_cache(C_NARR, true);
    rebuild_course_cache(C_INTRO, true);
}
mtrace($APPLY ? 'done' : 'dry run only — nothing was changed. Re-run with --apply.');
