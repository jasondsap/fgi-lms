<?php
namespace local_fgiembed;

/**
 * Completion mirroring between copies of the same item in different courses
 * (1.4.0, 12-2-26).
 *
 * Jennifer's rule for "An Introduction to Recovery Housing" (course 90), which
 * now contains everything in "An Introduction to NARR Levels of Recovery
 * Housing" (course 21): whatever a learner has completed or opened counts
 * wherever it appears. Finishing the NARR Levels lesson in one course ticks it
 * in the other; the same for the shared handouts.
 *
 * Groups live in plugin config, cmids comma-separated, groups separated by ';':
 *   php admin/cli/cfg.php --component=local_fgiembed --name=mirror_groups --set='32,901;905,311'
 *
 * When one member of a group becomes complete for a learner, every other
 * member is set complete for that learner, recorded as an override so that
 * automatic tracking (a SCORM with no attempt in that course, a file not yet
 * opened there) cannot flip it back. Completion never mirrors "incomplete".
 */
class observer {

    /** @return int[][] groups of cmids */
    public static function groups(): array {
        $raw = (string) get_config('local_fgiembed', 'mirror_groups');
        $groups = [];
        foreach (explode(';', $raw) as $part) {
            $ids = array_values(array_unique(array_filter(array_map('intval', preg_split('/[\s,]+/', $part)))));
            if (count($ids) > 1) {
                $groups[] = $ids;
            }
        }
        return $groups;
    }

    /**
     * Set one activity complete for one learner, as an override. Returns true
     * when the state changed. Does not depend on who is signed in: the
     * learner's own request triggers this, and a learner cannot override.
     */
    public static function complete(int $cmid, int $userid): bool {
        global $CFG;
        require_once($CFG->dirroot . '/lib/completionlib.php');

        [$course, $cm] = get_course_and_cm_from_cmid($cmid);
        $completion = new \completion_info($course);
        if (!$completion->is_enabled($cm)) {
            return false;
        }
        $data = $completion->get_data($cm, false, $userid);
        $state = (int) $data->completionstate;
        if ($state === COMPLETION_COMPLETE || $state === COMPLETION_COMPLETE_PASS) {
            return false;
        }
        $data->completionstate = COMPLETION_COMPLETE;
        $data->timemodified = time();
        $data->overrideby = get_admin()->id;
        $completion->internal_set_data($cm, $data);
        return true;
    }

    public static function completion_updated(\core\event\course_module_completion_updated $event): void {
        try {
            $state = (int) ($event->other['completionstate'] ?? 0);
            if ($state !== COMPLETION_COMPLETE && $state !== COMPLETION_COMPLETE_PASS) {
                return;
            }
            $cmid = (int) $event->contextinstanceid;
            $userid = (int) $event->relateduserid;
            if (!$cmid || !$userid) {
                return;
            }
            foreach (self::groups() as $group) {
                if (!in_array($cmid, $group, true)) {
                    continue;
                }
                foreach ($group as $other) {
                    if ($other !== $cmid) {
                        try {
                            self::complete($other, $userid);
                        } catch (\Throwable $e) {
                            debugging('local_fgiembed mirror cm ' . $other . ': ' . $e->getMessage(), DEBUG_DEVELOPER);
                        }
                    }
                }
            }
        } catch (\Throwable $e) {
            // Never let mirroring break the learner's own completion save.
            debugging('local_fgiembed mirror: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }
}
