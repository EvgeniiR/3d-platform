# Architecture decision record

This is the project's architecture decision record: the stable product and technical
choices that can otherwise look like unfinished implementation. Current structure and
behavior belong in [architecture.md](architecture.md) and its area files in
[architecture/](architecture/); server structure belongs in
[backend.md](backend.md).

A decision belongs here only when all three conditions hold:

- a real alternative was considered and rejected;
- the choice constrains future work;
- without the rationale, a maintainer could reasonably mistake the choice for a defect
  and "fix" it.

Four kinds of writing keep sliding in under that test and do not belong here, however
carefully reasoned:

- the wording or placement of a single control — document it in help only when needed
  to find or use the control; explain non-obvious implementation constraints beside the code;
- an ordinary defect fix — a stale reference cleaned up, a corrupted-state guard added —
  belongs in a regression test and, when needed, a code comment. Update architecture only
  if its description of a shared invariant or component boundary needs to change;
- a detail of one feature's own implementation — keep local detail beside the code;
  document responsibilities and interactions in the architecture documents, not as a standing decision;
- above all, a decision that merely applies an already-recorded decision to a new field,
  feature, or case. That is implementation of the original decision, not a second one:
  cite the original instead of writing a new number for it.

The record keeps the choice, its reason, and its accepted cost. Architecture documents
describe how the choice is implemented, and tests enforce its executable invariants.
Those roles may refer to the same rule without duplicating one another.

A review rewrites the previous decision and explicitly says what it replaces. Decision
numbers are identities, not ordering: source code refers to them, retired numbers remain
reserved, and a number is never reused.

## Product principles

## D-067. The platform serves a teacher, not a pupil

The primary work is preparing a lesson and presenting it to a class. Pupils do not own
accounts, save work, receive assignments, or write answers back to the teacher. They see
the drawing in class or open a shared copy.

The rejected alternative is a learning-management product with pupil identities,
assignments, assessment, and progress tracking. That product would require a different
privacy model, workflow, and interface. Shared copies (D-023), deliberate answer reveal
(D-024), hidden measurements (D-059), and minimal account data (D-064) follow from this
boundary.

## D-105. Presentations are authored lessons with their own engine

A presentation explains an idea rather than a problem: why a school drawing can be trusted, not how
this figure is solved. It is written by the project, played by the teacher step by step, and built on
its own stage, frame loop and interface. It reads nothing from the exact model and holds no document:
nothing is saved but a device preference, and there is no account, assignment or pupil answer (D-067).
A frame is a pure function of the step and its parameters, so going back and dragging need no second
path. It never presents a problem from the document, which stays in the workspace (D-099); it can only
hand the teacher over to the workspace. Motion follows D-084 and numbers follow D-003: a picture shows
what is true of the figure, and a rounded value says so.

The rejected alternatives are growing the walkthrough, a teacher's editor, and video. The walkthrough
answers one problem over an editable drawing; a general claim has no such drawing, and the exact model
would refuse what an explanation needs, such as a limit or a body taken apart. An editor is a second
product that would still lose to a slide deck, and the value lies in hand-staged content rather than
in authoring. Video cannot wait for a question or answer "and if the sun is lower?".

The accepted cost is a second renderer beside the scene, content that takes hand work and methodical
review for every topic, and pictures that no solver stands behind, so each claim on the screen needs
its own check.

## D-069. Refuse rather than approximate

When the exact model cannot support an operation, the platform refuses it and explains
why. It must not substitute a plausible number, draw a similar curve, or give a stronger
mathematical name to a nearby point.

The only permitted approximation is an explicitly marked decimal after an exact result,
using `≈` (D-003). This accepts that some meaningful problems cannot be completed in the
current exact domain. A visible refusal is safer in class than a convincing wrong answer.

Drawing a true curve numerically (the ellipse, parabola or hyperbola of an oblique cut of a cylinder or a
cone, sampled from the exact plane and body) is D-003, not a substitute: nothing is read off the samples,
and the section carries no measure the field cannot state.

An unfinished polyhedron is not an approximation and is not treated as a crash. It stays
visible with a precise explanation of what remains missing.

## D-070. The drawing follows school conventions

When a mathematically truthful school drawing differs from a literal projection, the
platform chooses the familiar school convention. Hidden polyhedron edges default to
dashes, coordinate axes are drawn as reference lines beneath the figure and are also construction
references (D-102), and a sphere has an equator so it does not read as a flat disk.

The rejected alternative is photorealistic or mechanically literal projection. It makes
the notation change with the camera and weakens the visual grammar used in textbooks.
This choice never permits false geometry: when a familiar picture would be mathematically
wrong, D-069 requires refusal instead.

## D-072. An accelerator does not create a second command model

The inspector owns an ordinary semantic action. Context menus, selection shortcuts,
repeat, and status hints may invoke or expose that action, but they do not reimplement
its geometry, availability, confirmation, wording, or undo behavior.

The rejected alternative is an independent fast path. Such paths drift silently: a later
guard or dependency check is added to one surface but not the other. An accelerator is
never the only route to an operation because the interactive-board scenario has neither
a keyboard nor a secondary mouse button (D-009).

Only constructive actions may opt into repeat. Repeat remembers a semantic construction
kind and resolves a fresh ordinary action for the new target; it never stores a target,
label, effect, or closure.

## D-073. Picking matches the rendered drawing

An object absent from the rendered drawing cannot be picked, highlighted, or remain as an
invisible active area. Conversely, a visible line remains pickable even when its surface
has no fill.

The rejected alternative is a separate hit-test model assembled from the full scene. It
lets hidden objects intercept clicks and makes the 3D scene, net, and projection disagree.
All drawings therefore consume the same semantic render record, with per-object hiding
removed once before both rendering and picking (D-055).

A filled surface is pickable as a region; an unfilled one is not. Removing the fill removes
the region from the drawing, and in a see-through drawing the same screen area belongs to
both the near and the far surface, so a click there has no unambiguous target. Edges,
outlines, and points that remain drawn stay pickable, including the silhouette of a round
solid: that outline is how an unfilled solid is selected.

## Model boundaries

## D-001. Polyhedra are convex; round solids are separate bodies

A platform polyhedron is a closed convex body derived from its vertices. Non-convex
topology, holes, concave faces, and sections with several contours are outside the product
domain. Supporting them would require an oriented-surface editor and different section,
triangulation, and visibility models rather than an extension of the current hull.

Cylinders, cones, and spheres are not encoded as exceptional face lists. They are a
second kind of body beside the polyhedron, and a scene may contain several bodies because
school problems commonly relate a round solid to a polyhedron.

The rejected alternatives are pretending that a vertex set describes an arbitrary
surface or forcing a smooth solid into polyhedron topology. Both would make the saved
model claim geometry it does not contain.

A polyhedron on chosen points of the scene — “polyhedron with vertices at the centres of the faces of a cube” — is a
second polyhedral body of the same kind: convex, stored as the points it is spanned by, its faces derived
by the same exact hull (D-030). It is drawn and measured — its kind, volume and surface — and is not a
figure: no sections, net or points on its surface; its filled faces are selected with their owning body retained, while its edges select the body (D-073). The rejected alternatives were a full
second figure, which multiplies every figure-level operation and its refusals by the number of such
bodies, and drawing its edges as ordinary segments, which stores a snapshot of an answer (D-092). The
accepted cost is that a teacher who wants to cut the inner body must build that body as the figure itself.


## D-030. Topology is derived from vertices and is not stored

Faces and topology edges are recomputed from the exact convex hull after every geometric
change. Templates and saved documents do not author a second face list.

Within the convex domain of D-001, a stored face list contains no independent information:
it can only repeat the hull or contradict it. A vertex inside the hull is therefore a
diagnostic about that vertex, not a reason to discard the surface built from the others.

Topology edges and teacher constructions remain different kinds of objects. Turning one
into the other would falsely claim that an authored line changed the hull.

## D-003. The model is exact; the screen may be numeric

Coordinates, semantic predicates, measurements, and solutions remain exact in the
supported algebraic domain. Camera movement, layout, and visual classification may use
floating-point numbers and documented tolerances.

The rejected alternatives are a fully symbolic computer-algebra system for pixel
geometry and approximate arithmetic in mathematical answers. The first adds complexity
without classroom value; the second violates D-069.

`π` remains a symbolic factor, and a decimal is shown only as a marked companion to the
exact expression. The exact carrier is deliberately narrower than a general CAS; its
representation is documented in `architecture/model.md`.

## D-004. There is one positive symbolic scale, `a`

A document may use ordinary numbers, one positive common scale `a`, or a conventional
unit of length. It does not support several independent symbolic parameters. Equations
in common-scale mode use normalized coordinates X = x/a, Y = y/a, Z = z/a consistently,
including intermediate equations; physical coordinates must not enter a dimensionless
numeric plane equation.

With one positive scale, signs of predicates remain decidable and dimension restoration
produces `a`, `a²`, and `a³`. With independent parameters such as `a` and `b`, even the
sign of `a-b` requires cases that propagate from exact predicates into topology and
visibility. That is a full CAS with conditional geometry, not an incremental extension.

A unit is a label, not another symbolic parameter. Its stable code is stored in the
document and localized only when displayed (D-021).

## D-035. A round-solid solver selects a body, not an embedding theorem

Volume and total-surface tasks select an existing cylinder, cone, or sphere. They do not
split into separate task kinds for free, inscribed, and circumscribed bodies.

Those words describe how the body is defined in the scene, while its measurement uses the
same formula. Duplicating a task kind for each relation would create several names and
implementations for one calculation and eventually let a solver disagree with the
body definition.

## Drawing semantics

## D-005. The scene and projection share one visibility rule

The 3D scene and orthographic projection ask one semantic visibility model whether a
line is visible. Occluders are the polyhedron and all round solids together, so one body
can hide a line belonging to another.

The rejected alternative is renderer-specific visibility. It gives two answers to the
same geometric question and makes fixes depend on which drawing exposed the defect.
The exact algorithms and the textbook exceptions required by D-070 belong in
`architecture/scene.md`.

The surface-fill control belongs to that same pair. A fill asserts that a solid is opaque,
so it is a rendering choice in the scene and in the orthographic projection, and switching
it off leaves lines with dashed hidden edges — the ordinary school drawing (D-070). A net is
not a picture of a solid in space but its surface laid flat: nothing stands behind anything
there, and the fill separates a face from the page instead of standing for opacity. The
control therefore does not reach the net, and that is not an omission.

## D-013. A mathematical point name is an assertion

The platform calls a point a face center, polyhedron center, incenter, or circumcenter only
when the current geometry proves that definition. Otherwise it uses an exact weaker name
or refuses the construction with a reason (D-069).

The rejected alternative is naming by visual proximity or by a generic average. Such a
point can move differently after an edit and can make a solver answer a different
question from the one shown to the class. Existence and representability are checked
separately and are re-evaluated after every relevant edit.

## D-036. A point on a round solid is a surface relation

Clicking a cylinder, cone, or sphere creates a dependent point on the selected surface,
not a snapshot of floating-point ray coordinates. The point remains on the same semantic
part of the body when its definition changes.

The rejected snapshot model loses the mathematical relation, produces unreadable rational
approximations, and cannot maintain dependencies. A body therefore has a stable identity
independent of its editable dimensions, and body deletion participates in the same
dependency graph as other constructions.

## D-083. A sphere has a distinguished vertical direction and no distinguished meridian

The model stores no axis for a sphere, yet every drawing and every surface chart uses one
global vertical direction: the equator lies in the horizontal plane through the centre, and
the surface chart splits hemispheres by that same direction. This is a choice, not a property
of the sphere. In a coordinate task `z` is height, so the equator lands in the plane that
already carries the base of a cylinder standing beside it.

No meridian is distinguished. Every plane through the vertical direction is equally valid, so
the platform draws none and asserts no absolute longitude. The rejected alternative fixes one
meridian by convention and draws it; that would claim a particular great circle belongs to the
body while nothing in the model could justify the choice.

The accepted cost is asymmetric naming. A latitude is verifiable against the drawn equator and
the poles, so it may enter a point's name. A longitude is meaningful only against the task's
coordinate frame or relative to another named point, and it is named only in that form.

## D-039. A construction is identified by its definition, not its position

A construction toggle finds its object by semantic definition. A point that happens to
occupy a face center is not the constructed center and must not be removed or reused as
one.

The rejected position-based identity gives geometrically coincident objects the wrong
behavior after an edit. For the same reason, the model does not introduce a new definition
when an existing definition already expresses the construction: aliases would duplicate
migration, validation, solution naming, and dependency behavior.

A definition that records a different mathematical assertion is not an alias. An angle on a
circle or a sphere is such a case: a chart coordinate locates the same point, but only the
angle lets the drawing and the solution call it by the quantity the statement names (D-013).
The test is whether the new definition asserts something the old one cannot, not whether the
two resolve to the same coordinates.

## D-047. Deletion that removes dependants asks first

An operation that would remove objects beyond its explicit target first asks for
confirmation and names the losses. Deleting an isolated auxiliary construction may remain
immediate; changing a polyhedron vertex always asks because it changes the figure itself.

The rejected alternative is silent cascade deletion. Its damage may become visible only
later and gives the teacher no way to connect the loss to the action. Dependency analysis
and deletion are one operation shared by every command surface (D-072).

## D-055. Per-object hiding belongs to the document

Hiding a construction is preparation of the lesson drawing, so the flag belongs to the
construction in the document. It survives save, export, and sharing and participates in
ordinary undo. It does not reset a prepared solution.

The rejected workspace-only flag would make a recipient see a different drawing from the
one the teacher prepared. The rejected cascade rule would hide additional objects that
were not requested. Hiding therefore affects exactly one construction, while task
references may force an object visible so that a solution never points into empty space.

Only constructions can be hidden. Hiding a polyhedron vertex, topology edge, or face would
describe a different figure rather than a cleaner drawing (D-030). A hidden construction
also ceases to be pickable under D-073.

A plane section is the one construction a task never forces back. Its polygon is normally
the answer the class is working towards, so hiding it is the ordinary preparation “construct
it yourselves”, and both the override and the disabled hide action would take that away. The accepted
cost is that a statement may name a plane whose cut is not on the drawing; this is safe
because the points the sentence actually says are forced visible by the rule above,
and a revealed solution step draws the cut from its own cue rather than from the object.

## D-092. A section is stored as its plane, not as its polygon

The scene records the cutting plane — its defining construction (D-097): three points in the
order the teacher named them, or points with the lines or plane they are parallel to — and
the body being cut (a plane in space cuts nothing, D-103), and the polygon is recomputed from the current figure every time, the
way a face circle is recomputed from its face.

The rejected alternative is to materialise the section once, as ordinary points and
segments. It is cheaper, needs no format change, and reuses machinery that already exists.
It also stores a snapshot of an answer: a later change to the figure moves the plane onto a
different set of edges, and the drawing goes on showing a closed chain that is no longer the
section. This scene stores what things are, and a section is its plane.

The accepted cost is a new kind of object — in the document, in picking, in hiding, in all
three drawings — and a section that cannot be built has to live in the document carrying its
reason instead of simply never being made. A plane that misses the figure, or touches it at
one vertex or along one edge, therefore resolves to an explanation and draws nothing
(D-069); the object catalogue and the inspector are where that explanation is read.

The same object cuts a round solid, and stores what it cuts beside the plane. The accepted
cost there is that its geometry stops being one shape: a cut of a cylinder or a cone is a
circle across the axis, a polygon through it and a conic (kept as its exact plane and body, the curve
drawn numerically) when oblique, and a sphere's is always a circle, so
`SectionGeometry` is a tagged union and drawing, area, corner naming and the offered
constructions each answer every branch. We rejected keeping the round cuts as the loose
points and segments they used to be. That was a stored snapshot of an answer — the very thing
this decision rejects for the polyhedron — and it left the platform with two ways to say
“section”, one of which silently went out of date when the solid was resized.

## D-097. A plane is kept as the construction that fixes it

A section's cutting plane, the plane of a point definition and a plane task field are stored
the way the teacher gave them: three points, or points together with the lines or the plane
they are parallel to. A line inside a point definition may likewise be a point and the line it
is parallel to. Resolution, identity, the spoken name and every solver read that definition;
none of them reduces it to three points.

The rejected alternative keeps «three points» everywhere and adds a hidden point K + (C − S)
for the third. It needs no new format, but the helper is a construction nobody made: a task
field forces it onto the drawing, the section's name spells it (“section KLX”), and the
premise «∥ SC» disappears, so the trace method would have to rediscover the parallel from
coordinates — exactly the evidence D-091 refuses as a reason.

The accepted cost is that every reader of a plane handles each form through one module, and a
method that has not learned a form refuses it rather than falling back to three points; the
solver has not learned a plane through a point perpendicular to a line. A
definition that fixes no plane — the line lies in it, the two lines are parallel, the point
lies on the given plane — is refused in words (D-069). Three-point records keep their shape and
their identities.

## D-102. The coordinate frame belongs to every scene, not to a scene type

The axes Ox, Oy, Oz and the coordinate planes Oxy, Oyz, Ozx are references that any point
definition may name: a projection onto an axis or onto a coordinate plane, a point on an axis,
the plane through a point perpendicular to an axis. The origin O is a definition of its own (D-039),
not a free point that happens to stand at (0; 0; 0). The frame's own vectors i, j, k are drawn with
the axes, not stored as objects. The lesson on the rectangular coordinate system is a scene
without a polyhedron, and it is built from these same references as a cube is.

The rejected alternatives are a coordinate scene type, and hidden helper points for the origin and
the unit points. A scene type would make every capability branch on it, and the coordinate
method in a cube, which the examination problems use, would not have the same constructions.
A hidden point is a construction nobody made (D-097): a deletion, a drag or a name would meet
it unexpectedly.

The accepted cost is that no solver has learned these constructions yet: a task that names a point
built from the frame is refused in words (D-069), and the origin reaches the solvers as the point
(0; 0; 0). A plane through a point is stored as perpendicular to an axis rather than «parallel to
a coordinate plane», because the second reading fails for a point lying in that plane, and it is
spoken as parallel. A coordinate plane becomes a visible object only as a plane in space (D-103),
built by the teacher and called Oxy, Oyz or Ozx, and the orthographic drawing may stand on it.

## D-103. A plane in space is a section that cuts nothing

A plane in space, offered in every scene, is a section whose target is the space itself, with a
Greek letter for a name (a coordinate plane has none: it is called Oxy, Oyz or Ozx). Its defining construction is stored as for any section (D-092, D-097);
the window drawn on it is derived from the points of the scene, and it has no measures of its
own. A line stays two scene points, and the line two planes share is two named points where the
lines of one plane meet the other, with an extended segment drawn through them. A point built on
a plane copies the plane's definition, and the letter is a display rule over it.

The rejected alternatives are a separate collection of planes, a first-class line object, and a
graph of references between objects. A collection would duplicate the section's picking, hiding,
colour, removal and persistence. A line object would need its own picking, naming and identity
rules beside the segment's, while the school construction only ever names two points of it. A
reference graph makes every deletion a negotiation between objects, where the platform already
records each construction as the definition that fixes it (D-039, D-097).

The accepted cost is that deleting a plane leaves the points built on it, because they hold the
definition and not the letter; that an intersection line carries two letters beyond the ones the
teacher chose; and that nothing is dashed behind a translucent window, so D-005 does not apply to
it and the piercing point of a line shows no gap. Beside a body the window is a wash over it: the area of
a body takes a press first, the plane is reached by its drawn side, or by a press on its fill where no body is under
the press, and its actions stand after the sections and out of the context menus.

## D-104. A teacher's solution is presented, not proved

A teacher can write their own steps for a drawing: a title, prose, TeX lines and the objects a step
lights or brings in, and an answer. It is a second source of the ordinary walkthrough (D-099), stored in
the scene beside the sketch so that undo, autosave, sharing and the rebuild of a figure carry it, and
labelled on the card as the teacher's and not checked by the platform. It exists with no task, with a task
the solver refuses and beside a solved one; it is never read by a solver, and its reveal does not depend on
the question.

The rejected alternatives are a fifth solution method and editable solver steps. A method is a complete,
justified argument (D-091), and a promise made over text nobody checked would be false in the one place
the platform must not lie; solver steps made editable would mix checked and unchecked lines in one proof.

The accepted cost is that a number written in a line stays as written when the figure is edited, that the
reveal of the teacher's steps is not restored after a reload (there is no checked proof to bind a disclosure
to, D-016), and that the typed answer is never compared with the exact model.

## D-094. The scene draws on request, not on every frame

The frame loop runs continuously, and a frame with nothing new to show skips the drawing inside
it; everything that changes the picture asks for a frame, and the loop pauses while the drawing is
off screen.

The rejected alternative is the obvious one: draw every frame and never think about it
again. It costs about five processor cores per browser where WebGL is computed on the
processor — every browser check without a graphics card — and a quarter of a core plus a
steady load on the card that is also drawing the teacher's desktop. An untouched board is
the normal state of this product, not an edge case: a figure stands on screen while the
lesson happens around it.

Stopping the loop outright was rejected as well. The browser suite measures the scene's
answers in animation frames, the orbit's inertia needs a call per frame to come to rest,
and a loop that has to be woken is a loop that can stay asleep; an idle frame that asks two
questions and returns costs about a twentieth of a core.

The accepted cost is a rule kept by hand: a public method written without the request fails no
check, and the drawing simply stops answering that call, noticed by eye in a lesson. It is held by
making the rule uniform (every public method), by a test that reads the source and names the
offender, and by `ScenePanel` repeating the request after its own commits (see «The frame loop» in
`architecture/scene.md`).

## D-095. Service metrics count workflows and unique visitors without accounts

The hosted application counts four fixed events: opening the application, the first saved
workspace change, preparing a solution, and creating a share. Event totals contain only a
UTC day, an event code, and an increment. With every event the web client also sends one
random browser token from local storage, without credentials. The server immediately
stores only its SHA-256 hash in `telemetry_visitors`, paired with the UTC day and the
country and first-level region resolved from the request address by a local city database.
Nothing else about the request is retained, and the rows are removed after 90 days.  The dashboard reports
distinct visitors per day, over rolling 7-, 30-, and 90-day windows, and by place, where
each visitor of a period counts once at the latest place known for them. Automated browsers,
crawlers, and the browser the operator reads the dashboard in are not counted, because each
would inflate a small audience without being a teacher.



The rejected alternative is user-level analytics: joining addresses, account identities, or
browser activity creates profiles and changes a geometry workspace into a system that
tracks teachers. Counting raw requests in access logs is rejected too: it mistakes reloads
and retries for product use. A geolocation web service is rejected because it would send
every teacher's address to a third party, usually abroad, and make a request depend on a
foreign service; a stored address or city-level place is rejected as more precise than the
question needs. A new event code, a finer place, or a longer retention period requires an
explicit product and privacy decision and a schema migration; adding arbitrary payload
properties is not permitted.

The accepted cost is an estimate of devices, not people: clearing browser storage, changing
browser, or using another device creates another visitor, and several people sharing a
browser count once. Place is only as good as the address: a VPN shows its server's country,
mobile networks often resolve to a distant regional centre, and the free database is
refreshed only when the image is built. The retained hash is pseudonymous technical data, so
it is visible only in the private operator report and has a fixed, short retention period.

## D-096. The aggregate dashboard belongs to one configured operator account

The hosted build may expose the anonymous totals through `#analytics`, but only after a
normal session has been matched to the one normalized email address in the server-only
`ADMIN_EMAIL` setting. The response contains only the aggregates the page shows and is
`private, no-store`; it contains no account, session, address, hash, or raw request data. The client
returns every other visitor to the ordinary application without rendering report content.
With no configured address the route is indistinguishable from an absent route.

The rejected alternative is a public counter or a new account role stored in the product
database. A public counter makes traffic data available to every visitor, while a role
creates administration lifecycle, recovery, and audit requirements that one operator does
not need. The accepted cost is a manual environment change when the operator account must
change.

## Document and persistence

## D-011. Autosave never edits a named lesson

The current draft and a named lesson are distinct records. Autosave writes only the draft;
opening a named lesson to inspect it must not change the saved lesson.

The rejected alternative makes viewing equivalent to editing. Manual save may update the
opened named lesson or create an explicitly named copy, while replacing the current
document preserves meaningful work in recovery.

## D-016. The document stores lesson preparation and validated solution progress

The document stores mathematics, deliberate
presentation preparation and bounded language-independent solution intent and disclosure so a teacher
can continue the same argument after reopening a lesson. Restoration reconstructs and validates the
current source and selected proof before revealing saved progress; computed proofs, live session handles,
old checkpoint drawings, camera, selection, open panels, capture and tools are not persisted.

Serializing accidental classroom state or trusting a saved proof is rejected: a laptop camera can be wrong
on a board, and changed conditions must not inherit another argument's answer. The accepted cost is
versioned progress validation, bounded capture and explicit recovery when an argument cannot be restored;
a matching saved deliberate disclosure may reopen, but an always-live-answer preference may not.

## D-019. A point id is derived from its birth name

A point receives a readable id derived from its name and keeps that id after renaming.
This makes the normal document format suitable for hand-written and generated documents
without a second source format.

The accepted cost is that equal names in different rebuilt figures do not prove object
identity. Template rebuilding therefore reports preserved identity explicitly rather than
inferring it from an id collision.

## D-075. Document validation reports what failed and where

Document parsing returns findings with paths instead of a boolean and never silently
drops unknown or invalid mathematical content. A hand-written or generated file that
opens looking plausible after data loss is worse than an explicit rejection.

Presentation fields may be repaired independently, and a dangling statement reference is
a warning because the application can create that state itself (D-012). These are explicit
exceptions, not a general recovery mode.

## D-076. The format migrates forward, not backward

Older supported documents advance through an explicit ordered migration chain before
validation. A document from a newer unsupported version is not guessed at, rewritten, or
deleted; it remains listed and exportable as incompatible.

Teachers retain documents across releases, so refusing to preserve old lessons is not an acceptable cost.

## D-021. Saved data is independent of interface language

Stored values use stable codes and canonical notation. Generated Russian labels are not
persisted; only text entered by a person may remain Russian. Expressions such as localized
decimal or function notation are canonicalized at the document boundary.

Point names use ASCII where they act as identifiers (`A1`) and mathematical subscripts
where people read them (`A₁`). The input field remains ASCII because it must be typeable
and must show the value it actually stores.

The rejected alternative stores localized labels as identity. It makes the same document
change meaning under another locale and creates migration problems when wording changes.

## D-032. A completed save never overwrites newer screen state

A save writes the revision it captured. Its acknowledgement may update the screen only if
the screen still shows that revision; edits made while disk or network I/O was in flight
remain visible and become the next draft.

The rejected last-completion-wins behavior loses typing without an error. The screen may
therefore be ahead of the saved named lesson, and the status must continue to call it a
draft until that newer revision is durable.

## Cloud and sharing

## D-022. Disk comes before the network

Cloud service is an optional layer over durable local storage. A save or deletion reaches
the local repository and its outbox atomically before any network attempt; synchronization
happens later and can be retried.

The rejected network-first model prevents work during an outage and places a remote
service on the path of every classroom save. Network unavailability may delay exchange,
but it must not delay the teacher.

## D-077. Repository namespaces follow the account uid

Signed-in libraries use a namespace derived from the account uid; signed-out work uses a
separate device namespace. Switching accounts neither deletes nor reveals another
namespace.

Device work moves into an account only by an explicit copy with a new document id, leaving
the original intact. Silent adoption on sign-in could assign one person's work to another
person who later uses the same device.

## D-098. The application opens with the last known account state

The device remembers the outcome of the last authoritative answer about the session: the
signed-in user, or "signed out". The next start opens at once with that outcome, so a
teacher who last worked in their account opens the account's library (its durable cache on
this device) even when `GET /api/auth/me` cannot be answered; the request, started at
module start, then confirms or corrects the state. The same user changes nothing on
screen, `401` or a lost session moves to the device namespace, another or newly signed-in
user switches namespace (D-077: nothing is deleted or revealed), and a network failure
keeps what was remembered. The first visit on a device has no record and waits for the
answer, as before; so does the return from a sign-in redirect, which must not open the
device library first and remount a moment later.

The rejected alternative treats "no answer" as "signed out". It makes the account's own library, sitting in IndexedDB on the same disk, invisible
exactly when the network was gone, which contradicts D-022: the network may delay exchange
but must not delay or hide the teacher's work. Waiting for the answer on every start was
rejected for the same reason on a network that hangs.

The accepted cost is that the account library is shown before the session is confirmed.
On a shared computer, a teacher who closes the browser without signing out leaves the
account open, as with a live session cookie today — and, while the device cannot reach the
server, even after that session has expired. The record holds no secret, and every request
to the server is still authorized by the cookie alone. The decision logic lives in
`src/auth/rememberedAuth.ts`.

## D-078. A conflict preserves both versions

When a document changed independently on two devices, neither branch is chosen for the
teacher. Both remain recoverable.

The server is authoritative for detecting the race; local comparison is only an
optimization. A background pull never replaces an already open document behind the
interface. A client-only detector has a race in which equal descendant revision numbers still overwrite another device's work.

## D-079. Deletion wins over an edit

An explicit confirmed deletion wins when it conflicts with an edit in either direction.
The displaced edited content is preserved as a separate scene or in recovery.

The rejected alternatives are silently resurrecting a deleted lesson and silently
discarding the edit. Deletion is carried as an explicit fact rather than inferred from
absence in a list.

## D-023. A share gives a copy, not access to a working document

Both share forms give the recipient an independent copy. Neither later author edits nor
recipient edits cross that boundary.

An online share addresses a separate random snapshot rather than the author's document id;
an embedded share carries the snapshot in the address. The rejected live-document link
would expose the teacher's working namespace and could change or fail after it had been
given to a class.

Opening a share cannot replace meaningful local work without a deliberate choice. Saved semantic solution intent and deliberate disclosure follow the same copy boundary and restore only after validation (D-016, D-024); live proof authority never enters the snapshot.

## D-026. Sharing snapshots are immutable, irrevocable, and owner-listed

Every online sharing action creates a new immutable snapshot with a random share id. An issued link
cannot be updated or revoked, including by deleting the source lesson or its account.

This is a strong promise to a class: a link must not change or stop working during a
lesson. Its accepted cost is irreversible publication, so publishing is explicit and
confirmed. A permanent publication-count quota is rejected because no user action could
free it; rate limits constrain growth without creating an unrecoverable wall.

Public reading requires a known id. Only the owner may enumerate publication metadata,
because the random id protects a snapshot only while the collection itself cannot be
listed.

Catalog publication is a separate explicit action under D-090; existing sharing snapshots
never enter public discovery automatically.

## Task and solution

## D-012. The statement is not solver input

A statement may be plain text or linked text, but solvers read only the task kind and its
structured fields. They do not parse Russian prose.

Generated round-body statements name the current target once. A template's declared height
may be repeated as a given only while the body's original axis references and exact
coordinate definitions still match that template. A measured height of an arbitrary
constructed body is not silently promoted into the problem's givens. Explicitly authored
axis/radius coordinates may instead be stated as givens. If a dependent construction needs
premises beyond this bounded generator, the untouched generated condition explicitly asks
for them and offers its linked editor. Authoring the condition transfers responsibility for
its prose to the teacher; the solver never guesses completeness from Russian text. Formula
solutions retain their own notice when they lack a built-in derivation of a dependent
body dimension. Editing prose does not remove that distinct proof limitation.

The rejected alternative is pasting a problem from a book and silently inferring the
mathematical task. Natural-language parsing can solve a different problem without making
the error visible. The teacher instead fills fields that show exactly what will be solved;
a broken statement reference therefore needs repair but does not invalidate otherwise
complete solver input.

## D-091. A solution method is a complete mathematical argument

The teacher chooses the argument used to explain a task: school geometry, volumes, or
coordinates and vectors. A geometric or volume solution must justify every derived quantity
from the structured premises and established school theorems. Coordinates may certify exact
geometry internally; they do not replace missing steps in the displayed argument. A volume
used to find a height must have been obtained independently of that height.

The rejected alternative wraps a universal coordinate calculation in a different title or
final formula. Such an answer can be numerically exact while teaching an incomplete or
circular proof. We accept that each method supports a bounded set of actual configurations,
checked again when the figure or task data change, and that some tasks offer only one method.
An unsupported method explains its limit and requires the teacher to choose an alternative.
No method parses the statement's prose or claims to solve arbitrary multipart exam proofs.

The selected method is lesson preparation (D-016); switching it is also available inside the
solution walkthrough (D-099) so the teacher can compare arguments for the same problem. The
construction, statement and camera stay in place, while answer and step reveal restart
deliberately (D-024). A saved lesson carries its method code and bounded proof-bound disclosure, never a computed proof (D-016).
Pressing “Solution walkthrough” prepares an available explanation from the saved exact data;
the teacher reveals its steps on the card. This requires no persisted proof or solved flag. Incomplete data still need
authoring, and unsupported methods still require an explicit alternative. Formula-only
body tasks show the applicable method as text instead of offering an empty comparison.

## D-100. Competing arguments retain independent proof provenance

One question often has several valid school arguments. Plans may share immutable checked inference
records only under the same original source authority, rule registry and semantic proof context; each
extracted certificate retains its concrete producer/output provenance, construction ownership and
plan-specific goal and presentation obligations. Fixed-world plans bind the complete construction
snapshot; an opt-in incremental arena may preserve checked records across freshly authenticated
append-only point definitions only while the full original frame, existing definitions and actual
checker dependencies remain compatible. Mutable search state and names stay session-owned, and an
original-source or existing-definition edit invalidates that arena instead of transporting old authority. Among retained printable proofs, the winner minimizes
checked mathematical work and auxiliary
construction burden under the explicit curriculum context, then a stable semantic signature; plan
identity breaks a remaining tie.
Compound operations retain their underlying work, and shared quantities and constructions count once.
This replaces selection by printed block count or recipe and discovery order: presentation bounds
constrain readability independently and never improve a proof's mathematical score. The selected proof
passes a fresh independent replay before presentation.

Enrolled domains rank complete rivals by a teaching objective instead: the number of distinct
teaching ideas (repeated instances of one technique join only along a real dependency or comparison),
the transitions between ideas, the operand arithmetic of the school-operation ledger, the
construction burden, and the presence of a general-purpose tool (law of cosines, Heron, the converse of Pythagoras
for perpendicularity, translation length, Stewart-type lengths, distance scaling) or of an auxiliary point outside the solid, under integer weights fitted to
reviewed preferences between rivals. The tool and exterior prices make such a route win only where no structural
argument completes; a lone detour still wins, and the section domains keep a profile without these two prices. One shared
factory builds the objective for every family adapter; a rating is cached by plan, goal obligations,
source snapshot, checked proof, registry, proof context and objective version, so it never depends on the
engine, a focused rule subset or a rendering. The objective is applied to every complete candidate before
any retention limit, in both search engines, so a candidate the base order would discard can still win;
presentability is decided afterwards, in rank order, by the one finalization. A domain is enrolled only after
complete substantive measurement of its declared candidate domain and review of its changed winners; an
explicit table owns the decision and its reason, and any other domain keeps the base objective. One
competition never mixes the two: when some eligible candidate has work the ledger cannot price, a new domain
ranks the whole pool by the base objective, while the grandfathered section domains rank unpriced rivals after
every priced one; the policy and the counts are visible in the selection diagnostics. The preferences are
attributable agent assessments, not teacher approval; the cost is a larger extraction before ranking,
bounded by the unchanged goal budget. A first proof that applies such a tool meets a rival search that forbids every tool class; the rival replaces it only when the objective rates the rival strictly cheaper, so an equal-price swap of one tool for another never happens.

Every typed family finalizes its winner through one independent displayed-derivation contract that reads the
checked proof against the final printed stages, never an emitter's own account. A structural violation
rejects a candidate; a content gap (an omitted conclusion, operand or witness) only defers it behind any
complete rival, and when none exists the best-ranked formatted argument is published with its gaps recorded
in the selection diagnostics. The accepted cost is that an incomplete explanation of a proved answer can
reach the teacher instead of a refusal.

## D-101. Roles come from structural producers inside one shared session

A geometric-method producer finds the roles of a school argument (which point is the foot of an altitude, which triangle is
equilateral or isosceles, which line is perpendicular to which plane, which lines are parallel or equal) in the structural
index of the source snapshot: exact positions of a bounded set of given and canonical points. It proposes them as objects and
open obligations inside the one shared search session, ordinary theorem rules check every role, and independent replay checks
the proof again; coordinates only propose (D-091). A producer never reads the figure kind, a base size, a source mode or a
vertex index. Figure knowledge enters once, through the provider of the index, so a relabelled or neighbouring question
is solved by the same argument.

This replaces the earlier decision that a plan producer (a recipe per figure and question, later a technique per role scheme)
finds the roles and that the plans of a family compete. Recipes and plan pools find no roles any more. The rejected alternatives are
a recipe per figure and question (each neighbour of a task-book problem needed another recipe, a relabelled question was solved
differently, and the same argument printed differently on another figure) and technique-first search with the open search as a
fallback (two engines; the technique catalogue won 10 of 163 proofs, the recipes 144). The accepted cost is that a producer
proposes only what the index shows: an argument whose roles the index cannot name (a foot that is no index point, a
construction outside the constructor catalogue) still falls to a general-purpose tool or to a refusal, and a proposal that
fails its check costs search work. Structure is searched before general-purpose tools within a bounded head start, and a proof
that used a tool meets one bounded rival search without any tool, so the result is not exhaustive.

The rejected alternatives are a shared mutable proof with partial rollback and treating more compact
formula packaging as a simpler argument. A rival's leftover points or established lengths can enter a
shared proof without their derivation, while packing more work into one block can conceal a harder
argument. The accepted cost is concrete certificate extraction, audited mathematical work and bounded
generation and search, with source authority and theorem premises checked again at the public
certificate boundary.

## D-014. A linked statement is a sequence of typed tokens

Linked statements remain editable text, while each dynamic reference is a typed stable
reference rather than a label or an escape sequence embedded in a string.

The rejected string-substitution model cannot distinguish a renamed object from ordinary
text and encourages guesses when an object disappears. A missing reference stays visibly
broken. A task-field token is the field itself rather than a replaceable copy (D-061).

## D-024. Answer reveal has one deliberate flow

A fresh solve or changed selected argument starts with its answer hidden; the prominent reveal action opens it. Matching saved deliberate disclosure may restore only after current-source and proof validation (D-016); no saved always-live preference bypasses this flow.

A separate exception is an exploration the teacher opens deliberately during the lesson,
“Update answer as you edit”, offered only over an answer that is already shown. While it lasts, a
change of the question's values — a point moved along its segment, face or surface, a ratio
or a dimension typed — recomputes the solution in place and keeps the answer and the open
steps. Any change of the question's structure — a point added, removed, renamed or attached
to other objects, another construction, other task data, another figure or method — ends
the exploration and hides the answer as before. The following-answer mode itself is transient: never saved, shared or undone, and gone with a replaced document or a reload. A
position the solver refuses shows the refusal in the answer's place, never the previous
number beside a moved point (D-069).

The reason is the one classroom question a fixed answer cannot settle without moving a point: where does the angle become 45°?

During the solution walkthrough (D-099) what the teacher draws after entry is drawing, not
question, until the task data or the statement name it; what existed on entry is the question as
before, and changing it hides the answer (details in «Solution steps», `architecture/solver.md`).

The rejected automatic or unvalidated reveal can expose an answer belonging to another argument; only deliberate disclosure bound to the validated current proof is retained (D-016, D-067). For the
same reason a saved «always keep the answer live» preference was rejected: it would open the
answer on the next reopening of the lesson, before the class has seen the question. The
accepted cost is that the teacher switches the exploration on again in every lesson and after
every change of structure, and that every new kind of point definition must declare which of
its fields are values (`questionShape`). A construction drawn during the walkthrough remains outside the saved question until task or statement references require it; unrelated additions preserve the selected argument.

## D-042. The user starts a capture mode

A mode that redirects drawing clicks into task data or another operation starts only
after an explicit user action. Loading, reloading, creating, rebuilding, and undo do not
restore such a mode.

The rejected implicit restoration greets the teacher with an invisible mode in which a
click does something other than selection. Mutually exclusive captures replace one
another, and every mode has a visible cancel action.

## D-059. Measurements stay hidden until the teacher reveals them

Selecting an object asks about it; it does not automatically show the area, length,
radius, or volume that the class may be solving for. The inspector reveals computed
measurements only after a deliberate action.

The rejected automatic reveal turns an ordinary click at the board into disclosure of the
answer. Coordinates and an object's defining description remain visible because they are
input, not computed results. A measurement deliberately placed on the drawing is saved as
prepared state, while an inspector reveal is transient (D-016). The solution walkthrough
(D-099) uses the ordinary inspector, so the reveal is the same everywhere. 

## D-060. Every solution step names its own drawing cues

Each solution step owns a non-empty semantic cue set chosen by the solver. The displayed
drawing is therefore a function of the step itself, not of its position or the previously
visited step.

The rejected UI inheritance moves solution meaning into presentation state. An arithmetic
step could then erase or accidentally inherit the objects whose values it discusses.

## D-061. Statement fields and task data are two views of one state

A task-field token in the linked statement is the actual structured field, not a copied
reference. Filling or clearing it through either the statement or task-data panel performs
the same semantic action.

The statement may omit a field because it is not solver input (D-012), but the mismatch
remains visible and repairable. The rejected duplicated state would let the prose name one
object while the solver used another.

## Workspace

## D-009. Desktop is primary; an interactive board is secondary

The primary workspace is a desktop computer used with a mouse. The secondary workspace is
an interactive board, where primary actions must work without hover, a keyboard, or a
secondary button and need sufficiently large targets.

Phones and tablets are not target workspaces. A vertical screen cannot keep the drawing
beside both authoring columns without changing the product into a different workflow.
Narrow layouts prevent breakage and horizontal scrolling; they do not promise a supported
mobile authoring experience.

## D-037. The construction column has one route, not independent flags

The left column uses one route state for overview, editor and add flows. A
selection overlays the route it came from and returns to that route.

The rejected independent-flag model permits impossible combinations and makes Back discard
the user's origin. The route is exposed in markup so its visible state can be tested. 

## D-081. Editing ownership is assigned once

The editor owns the base figure: template, dimensions, and vertex coordinates. The
overview's object list and the inspector own scene objects. The measurement scale belongs to the whole document, including when edited beside figure dimensions.

The rejected alternative edits one object from several unrelated surfaces. It creates
duplicate controls, competing selection state, and inconsistent validation.

## D-082. There is one transient semantic selection state

All drawings translate local hit results into one semantic selection state. It holds up to
three objects, in the order they were named — the first being the one an action over
several objects starts from (D-093) — but there is no second parallel selection field
owned by another renderer or panel.

Selection is workspace state: it is validated against the current scene and disappears
when its object disappears, but it does not enter the document, autosave, or undo history
(D-016).

## D-093. An action over several objects is offered on one of them

An action that needs more than one object is offered on every object it can start from.
The button names the whole result — “Construct the intersection point with another line…” — and,
once pressed, asks for what is still missing by pointing at any drawing (D-042). Nothing
is reachable only through a selection that happened to form in the right combination.

The rejected alternative is the selection-first model CAD tools are built on: choose the objects, then discover what can be done with them.
It put a button “Select second object” in every object's inspector, which a teacher had
to press *before* learning that anything could be done with a pair at all, so the pair
constructions — a section through a line and a point, the intersection of two lines, the
angle question, the distance question — were effectively undiscoverable. A modifier-click
is no answer either: the second workspace is a board with neither keyboard nor hover
(D-009).

Every later action over several objects must therefore provide an entry from a single
object, and must be listed among that object's own actions;
`src/app/multiObjectActions.test.ts` holds the property over every object of a scene
rather than over a chosen example. The accepted cost is a longer list under one object,
and the same construction reachable two ways — by pointing after the action, or by
Ctrl/Cmd-click before it. One table words both and plans neither (D-072), so the two
routes cannot drift apart.

## D-099. The solution is explained in the workspace, not in a separate presentation mode

“Solution walkthrough” computes the solution with its answer hidden (D-024) and turns the
workspace into the walkthrough layout: the statement and the steps on a large card beside the
drawing. The top bar, the drawing tabs, the view controls, annotations and the whole tool rail
stay; nothing in the walkthrough is read-only, and a construction drawn during the walkthrough
that the task does not name leaves the answer and the open steps in place (D-024). On entry the
workspace remembers the document. While the drawing differs from it, the card names the
differences in words and offers one undoable return to the start; leaving the walkthrough keeps
what was built and says so, with Remove and Keep.

The rejected alternative is a separate presentation mode: a second workspace that hid the top
bar, folded both columns into drawers, emptied the tool rail, mounted a read-only inspector and
let through one allowed edit. Every classroom need — moving a section's plane, dragging a point
while the answer follows it, drawing the auxiliary line a pupil asks for, undoing a slip — had to
be argued in as an exception or meant leaving the lesson. A visible, undoable way back protects
the prepared lesson better than a lock.

The accepted cost is that any edit is possible in front of the class, and an edit of the question
itself restarts the reveal as D-024 requires. The old walkthrough checkpoint remains workspace state (D-016); saved intent and disclosure restore against the current drawing as a new baseline, without serializing the old checkpoint or live proof. A
drawing with neither a solvable question nor a teacher's own solution (D-104) has no walkthrough; the browser's full screen shows it.

## Server and authentication

## D-027. The server is authoritative for cloud writes

The server validates authorization, envelope limits, and the complete document before a
cloud write. It uses the same document parser as the client; client validation improves
feedback but grants no authority.

The rejected trust-the-client model lets malformed or unauthorized data become durable.
The database enforces storage invariants, while document semantics remain in the shared
parser so a schema migration cannot accidentally introduce a second document model
(D-075).

Session, origin, quota, and database mechanisms are documented in `backend.md`.

## D-028. The platform owns its backend

The platform uses its own server and database rather than a managed document cloud. This
provides server-side validation of document content, control over teacher data, and
predictable costs independent of a vendor's operation-based pricing.

The accepted cost is operating one server: upgrades, verified backups, monitoring, and a
single point of failure. The application remains locally self-sufficient, so an outage
delays authentication, synchronization, and online shares but not lesson preparation
(D-022, D-027).

## D-089. The hosted page outlives the network it arrived over

A service worker keeps the last page that loaded, with the files the build lists for it, and
serves them whenever the network does not answer, and it is registered for the whole origin rather than for the folder it is
served from (`public/sw.js`, `infra/Caddyfile`). The bare domain answers with a redirect
to `/stereometry/`, and a browser with no network cannot follow a redirect: a worker
scoped to its own folder would still leave the teacher at an error page at the address
they actually type. Within that scope, only the bare domain and stereometry entry addresses
use the offline page. Only an answer that arrived whole replaces the stored copy, so a
deploy in progress does not overwrite the page that still works.

A network that neither answers nor fails counts as no network. The worker waits three
seconds for the page and, when a stored copy exists, serves that copy instead; the request
is not abandoned, and if it completes it refreshes the store for the next open. Without a
stored copy it keeps waiting, as the browser would. A school Wi-Fi without internet or a
captive portal leaves a request hanging for as long as the browser's own timeout, which
can be minutes, and a page that can open offline must not be held hostage by a network
that gives it no answer to act on.

The rejected alternative is cache first — serve the stored page and revalidate behind it.
It paints sooner, but it shows a lesson on yesterday's build for one visit even on a good
network, and a class watching a projector is the wrong place to learn that. The accepted
costs are the widened scope — `Service-Worker-Allowed` has to survive every rewrite of the
host configuration — and a stored page that can be one deploy old: after an outage, and on
a very slow network, where the teacher may get the previous build for one visit. This is
what makes D-028's promise true for a teacher who reaches the platform over the web, the
only way it is served (D-022, D-028).

## D-029. Authentication offers a password and external providers

A teacher may use an email-address password or an external identity provider, and all
methods converge on one account under D-065. 

External-only authentication can lock a teacher out when available providers change.
Password authentication adds password hashing and email delivery, but it supplies a route
independent of an identity provider. A password chosen at registration takes effect only
when the address is confirmed by a link opened in the browser that submitted the
registration; the link opened anywhere else makes the mailbox owner set the password
instead. Either way the person who merely typed another person's address cannot give it a
password. A registration form never changes the password of an already verified account.

Current providers and mail delivery belong in `backend.md`, not in this decision.

## D-064. Public authorship uses an explicit profile name

The account email remains the identity for sign-in and recovery (D-065). A teacher may
separately set one public name or pseudonym for task-book publications and discussion.
The platform does not obtain this name or an avatar from an authentication provider.

Publication and comment labels use the current public profile, so changing the name
updates every attribution. Public responses never substitute an email or expose the
private account identifier. A missing/deleted author has a neutral label. 

## D-065. Account identity is a verified email address

Password and provider identities converge only when both sides have verified the same
email address. This lets a teacher reach one library through several sign-in methods
without making an unverified provider assertion a key to that library.

The rejected merge-by-unverified-email rule enables account takeover. If a verified owner
claims an address held only by an unverified account, the verified owner takes the address
and the old credentials are removed; retaining any of them would retain an attacker's
access. A session may attach or remove providers, but the last sign-in method cannot be
removed.

## D-066. Passwords use standard-library `scrypt`

Password hashes use `scrypt` from the standard library rather than a native argon2id
dependency. Argon2id is preferable in isolation, but the additional binary build and
upgrade path is not justified for a service maintained by one person.

Cost parameters are stored with each hash so they can rise without invalidating old
passwords. The accepted tradeoff is a sufficient, widely reviewed primitive rather than
the strongest available password-hashing choice.

## D-084. Animated unfolding must remain an isometry

An animated net may move rigid faces or continuously develop a zero-curvature surface.
The cone animation (a frustum folds as the part of its whole cone) changes its half-angle while rescaling azimuth so the intrinsic metric
is unchanged, and its endpoint is the same `SolidNet` used by the flat drawing. The base
disk moves as one rigid piece. Cylinders remain static nets until they receive an equally
explicit rolling model, and spheres remain unsupported.

The rejected alternative is a vertex-wise morph between the spatial mesh and the flat
outline. It looks plausible but stretches lengths during the transition, teaching a false
geometric operation. A separate approximate endpoint is rejected as well because the
animated scene and the net panel could then disagree about the same surface.

## D-090. Publishing to the task book is separate from sharing

Sharing issues an immutable classroom snapshot under D-026. Publishing to the task book
creates a separate, explicitly reviewed snapshot with a public profile attribution.
Only catalog publications can be discovered; old sharing links remain unlisted.

A publication can be withdrawn from discovery and restored by its author. Its known
address, prepared copies, publication date, and opening count survive withdrawal. Account
deletion removes its listing while keeping the known address readable. Content is a
snapshot; editing the working scene never silently edits the public task.

Views mean successfully accepted scene openings, deduplicated per publication, browser
token, and UTC day, excluding its signed-in owner. Fetching a preview or declining an
opening does not count. Metrics are best effort and never block local work.

Built-in and published tasks share a public discussion model: authenticated people with
an explicit public name can keep one changeable/removable like or dislike per task, and
post plain-text comments. Only a comment's author can remove it through the user API.
Discussion and votes are server data, independent of mathematical document state.

## Retired decisions

These numbers are reserved and never reused: D-002, D-006, D-007, D-008, D-010, D-015, D-017, D-018,
D-020, D-025, D-031, D-033, D-034, D-038, D-040, D-041, D-043, D-044, D-045, D-046, D-048, D-049,
D-050, D-051, D-052, D-053, D-054, D-056, D-057, D-058, D-062, D-063, D-068, D-071, D-074, D-080,
D-085, D-086, D-087, D-088. No source file cites them; their surviving substance is in the entries
above, in [the architecture](architecture.md) or in [AGENTS.md](../AGENTS.md).
