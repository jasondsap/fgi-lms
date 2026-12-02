<?php
// 1.4.0 (12-2-26): mirror completion between copies of the same item in
// different courses. See classes/observer.php.
defined('MOODLE_INTERNAL') || die();

$observers = [
    [
        'eventname' => '\core\event\course_module_completion_updated',
        'callback'  => '\local_fgiembed\observer::completion_updated',
        'internal'  => false,
    ],
];
