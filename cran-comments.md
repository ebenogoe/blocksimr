## Submission

This is a new submission.

## R CMD check results

0 errors | 0 warnings | 1 note

* New submission.
* 'FounderForge' is in Suggests and is not in a mainstream repository. It is
  optional: it is only used through `requireNamespace()`, to open a companion app
  that prepares founder populations. The Description field says where to get it.

## Notes for the reviewer

* The package bundles the 'Blockly' library, icons from 'Lucide' and help text
  from 'AlphaSimR'. Their copyright holders are in Authors@R, and their licences
  are described in inst/COPYRIGHTS.
* Tests that compare the JavaScript code generator with stored scripts need
  'Node.js' and are skipped when it is not set up. The stored scripts themselves
  are run in the tests.
* Simulations run in a separate R process. The functions in R/worker.R that clear
  and fill the global environment only do so in that process.
