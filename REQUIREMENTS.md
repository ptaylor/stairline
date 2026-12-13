

## Overview

Stairlíne is a web app for creating and viewing historical timelines.   It makes use of LLM models for the construction of new timelines and then allows viewing of any previously created timeline.   The UX is extreemely imporant: all rendering must be beautiful and clear with no clutter.    

Examples of timelines are:
* Classical music composers.
* 18th/19th century Russian authors
* European wars
* Hollywood Movies

Any prose created by the LLMs must be free of AI smells and AI slop.    The prose must use plain english and be concise but not dense.

All information must be accurate and truthful.   DO NOT MAKE ANYTING UP OR CHANGE ANY FACTS.     It is ok to be undertain about something (for example an exact date) bu

## Timelines View 

The opening tab/view of the webapp is the list of timelines available:
* A timeline consits of a short name (e.g. Classical Music Composers), a short descriptions (1 - 3 sentences), and the timebounds of the timeline.
* The timelines can be listed either alphabetically by name or by modification/creation time.
* The timelines can be searched and this uses the nane and description fields.
* A "+" or similar allows creation of a new timeline (see below)
* A timeline can be deleted (trash icon) which requires confirmation.
* The name and description of a timeline can be changed (pencil icon) which updates the modification time.
* For now the timebounds cannot be changed.
* Each timeline also has metadata which can be viewed (see below)


## Timeline Creation

Timeline creation is done using LLM models in two phases:
1. Gathering requirements.   Here the user enteres the name and description of the timeline and the LLM is uses to gather any additonal information needed or to clarify any details and iterate on this until there is sufficient details to create the timeline.   This must not take too long and there must be an option to abort the process.   It should be possible to not need any iterations.   The LLM is free to change the name, decsription an timebounds but the user must confirm the details before submitting to create the timeline.   The folowing are possible:
  * Fixing spelling and grammer.
  * Suggesting a better title or description.
  * Filling in missing details like the timebounds.  eg If I ask for Classical Music Composers with no timebounds then suggest a suitable timebounds.   
  * Allow some lattitue - eg if I ask for 20th Century Irish Writers then allow writers born in the 19th Centrary or Living in the 21st Century.
2. Timeline creation.  Here a LLM is used to create the timeline based on the requirements:
  * A different LLM model can be used if preferred.
  * The information retireved from the LLM must be in a standard format so all timeouts can be rendered easily.   Use a schema if necessary
  * A timeline can be a single line or multiple overlapping lines depending on the requirements.
  * Timelnies should consist of notable items and events.  For example a Classiscal composer timeline would have a line for each Composer and notable events would be important Compositions and other events like moving to a different country.
3. References.  Each point in a timeline should have a reference doc (e.g. Wikipedia) which can be linked when viewing the timeline.


## Timeline Viewing

When a timeline is selected for viewing it is rendered as follows:
* Horizontally left to right (older to newer)
* Clean, clear, crips and beautiful.
* Allow searching for a particualr item/event in a timeline
* Allow easily zooming in on a particluar year, decade or century.
* Smooth scrolling left and right with arrows, trackpad or mouse.


## LLM Meta Data 

Each timeline maintains a history of the metadata uses when inteacting with an LLM which is stored persistencly and can be viewed from the main timeline list view.  Information inclues
* The LLM endpoint used.
* The LLM model/effort and other parameters used.
* The input prompt and raw output.
* Timestamps and timings
* Model token usage and cost.


## Admin/Settings

An admin tab/view allows setting the following
* The LLM model(s) used and other paramerters like effort.
* Prompt templates (if needed)


## LLM Model Enpoints

The inital verrsion will use OpenRouter and credentails will be supplied by environment variable.

## Deployment

For the initial version only local deployments are needed.    A command called 'stairline' runs the webapp on a port and opens the webpage.


## Storage

Data needed by the app should be stored in the local storage directory (~/.local/state/stairline by default).   Consider using a simple textual format for the initial version assuming the amount of data is not too large.

