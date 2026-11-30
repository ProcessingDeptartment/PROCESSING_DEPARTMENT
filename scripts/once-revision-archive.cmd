@echo off
rem ONE-OFF: switch the archive to one version per revision, and re-export every completed record with the revision
rem that was in force on its submission date. Run once, then go back to archive-all.cmd as normal.
rem   1. Templates: archive the latest version of every revision; move older versions of the same revision to
rem      PROCESSING ARCHIVE\_superseded-versions (moved, not deleted).
rem   2. Completed records: re-archive ALL of them, each stamped with its revision.
rem   3. PDFs: re-make every completed-record PDF from its revision's form, then make any missing template PDFs.
rem   4. Re-copy the record PDFs to 27. Completed records (newest version only) and remove outdated copies there.
rem Takes a while (step 3 prints every record). Safe to run again if it stops part-way.
title once-revision-archive
cd /d "%~dp0.."
set FAILED=
echo Started %date% %time%

echo. & echo === 1/4  Template revisions ===
node scripts\archive-record-def-history.mjs || set FAILED=1

echo. & echo === 2/4  Completed records (all, with revision) ===
node scripts\archive-completed-records.mjs --force || set FAILED=1

echo. & echo === 3/4  PDFs ===
node scripts\archive-pdfs.mjs --type completed-record --force || set FAILED=1
node scripts\archive-pdfs.mjs --type record-def || set FAILED=1

echo. & echo === 4/4  PDF export to 27. Completed records (copy newest, remove outdated) ===
node scripts\export-pdfs.mjs || set FAILED=1

echo.
if defined FAILED (echo *** FINISHED WITH PROBLEMS - see the lines marked FAILED above. Run this again to retry. ***) else (echo Finished OK.)
echo.
pause
