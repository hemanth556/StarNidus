const express = require("express");
const mongoose = require("mongoose");
const Company = require("../models/company");
const CompanyMember = require("../models/companyMember");
const Job = require("../models/job");
const JobApplication = require("../models/jobApplication");
const Project = require("../models/project");
const { presentApplicationEvidence, coverageStages } = require("../Utils/applicationEvidence");
const { formatPublicProfile } = require("../Utils/profileOverview");
const { parseInterviewDetails } = require("../Emails/applicationDecisionEmail");
const { deliverApplicationDecisionEmail } = require("../Jobs/applicationDecisionEmails");

const employerJobRouter = express.Router({ mergeParams: true });
async function canManageCompanyJobs(companyId, userId) {
  const [company, membership] = await Promise.all([
    Company.exists({ _id: companyId, verificationStatus: "verified" }),
    CompanyMember.exists({
      companyId,
      userId,
      role: { $in: ["owner", "hiring_manager"] },
      status: "active",
    }),
  ]);

  return Boolean(company && membership);
}

function readJobDetails(body) {
  const { title, description, workArrangement, location = "", requirements } = body ?? {};

  if (
    !Array.isArray(requirements) || requirements.length < 1 || requirements.length > 10 ||
    requirements.some((item) => typeof item?.description !== "string")
  ) {
    return null;
  }

  return {
    title, description, workArrangement, location,
    requirements: requirements.map(({ description }) => ({ description })),
  };
}

function handleJobSaveError(error, res, fallback) {
  if (error.name === "ValidationError") {
    return res.status(400).json({
      message: "Check the job details and try again.",
      errors: Object.fromEntries(
        Object.entries(error.errors).map(([field, issue]) => [field, issue.message])
      ),
    });
  }

  console.error(fallback, error);
  return res.status(500).json({ message: fallback });
}

employerJobRouter.post("/", async (req, res) => {
  const { companyId } = req.params;

  if (!mongoose.isObjectIdOrHexString(companyId)) {
    return res.status(400).json({ message: "Invalid company ID." });
  }

  const details = readJobDetails(req.body);
  if (!details) {
    return res.status(400).json({
      message: "Add between 1 and 10 requirements, each with a description.",
    });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({
        message: "You need active hiring access to this verified company.",
      });
    }

    const job = await Job.create({
      companyId,
      createdBy: req.user._id,
      ...details,
    });

    return res.status(201).json({
      jobId: job.id,
      companyId: job.companyId,
      title: job.title,
      status: job.status,
    });
  } catch (error) {
    return handleJobSaveError(error, res, "Could not create the job.");
  }
});


employerJobRouter.patch("/:jobId/publish", async (req, res) => {
  const { companyId, jobId } = req.params;

  if (
    !mongoose.isObjectIdOrHexString(companyId) ||
    !mongoose.isObjectIdOrHexString(jobId)
  ) {
    return res.status(400).json({ message: "Invalid company or job ID." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({
        message: "You need active hiring access to this verified company.",
      });
    }

    const job = await Job.findOneAndUpdate(
      { _id: jobId, companyId, status: "draft" },
      { $set: { status: "published", publishedAt: new Date() } },
      { returnDocument: "after", runValidators: true }
    );

    if (!job) {
      const existingJob = await Job.exists({ _id: jobId, companyId });

      if (!existingJob) {
        return res.status(404).json({ message: "Job not found." });
      }

      return res.status(409).json({ message: "Only draft jobs can be published." });
    }

    return res.json({
      jobId: job.id,
      companyId: job.companyId,
      status: job.status,
      publishedAt: job.publishedAt,
    });
  } catch (error) {
    console.error("Job publishing failed", error);
    return res.status(500).json({ message: "Could not publish the job." });
  }
});

const PAGE_SIZE = 20;
const applicationStatusTransitions = new Map([
  ["submitted", ["in_review", "interview_invited", "declined"]],
  ["in_review", ["interview_invited", "declined"]],
  ["interview_invited", ["declined"]],
  ["declined", []],
]);
const reviewStatuses = new Set(["in_review", "interview_invited", "declined"]);

employerJobRouter.get("/", async (req, res) => {
  const { companyId } = req.params;
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;

  if (!mongoose.isObjectIdOrHexString(companyId)) {
    return res.status(400).json({ message: "Invalid company ID." });
  }

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({
        message: "You need active hiring access to this verified company.",
      });
    }

    const jobs = await Job.find({ companyId })
      .select("title status workArrangement location createdAt publishedAt closedAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(offset)
      .limit(PAGE_SIZE + 1)
      .lean();

    return res.json({
      data: jobs.slice(0, PAGE_SIZE),
      page,
      hasMore: jobs.length > PAGE_SIZE,
    });
  } catch (error) {
    console.error("Loading employer jobs failed", error);
    return res.status(500).json({ message: "Could not load company jobs." });
  }
});

employerJobRouter.get("/:jobId", async (req, res) => {
  const { companyId, jobId } = req.params;
  if (![companyId, jobId].every((id) => mongoose.isObjectIdOrHexString(id))) {
    return res.status(400).json({ message: "Invalid company or job ID." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({ message: "You need active hiring access to this verified company." });
    }

    const job = await Job.findOne({ _id: jobId, companyId })
      .select("companyId title description workArrangement location requirements status __v")
      .lean();
    if (!job) return res.status(404).json({ message: "Job not found." });
    if (job.status !== "draft") {
      return res.status(409).json({ message: "Only draft jobs can be edited." });
    }

    const { _id, __v, ...details } = job;
    return res.json({ ...details, jobId: _id, revision: __v ?? 0 });
  } catch (error) {
    console.error("Loading job draft failed", error);
    return res.status(500).json({ message: "Could not load the job draft." });
  }
});

employerJobRouter.patch("/:jobId", async (req, res) => {
  const { companyId, jobId } = req.params;
  const { revision } = req.body ?? {};
  if (![companyId, jobId].every((id) => mongoose.isObjectIdOrHexString(id))) {
    return res.status(400).json({ message: "Invalid company or job ID." });
  }

  const details = readJobDetails(req.body);
  if (!details) {
    return res.status(400).json({ message: "Add between 1 and 10 requirements, each with a description." });
  }
  if (!Number.isSafeInteger(revision) || revision < 0) {
    return res.status(400).json({ message: "Invalid draft revision. Reopen the draft and try again." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({ message: "You need active hiring access to this verified company." });
    }

    await new Job({ ...details, companyId, createdBy: req.user._id }).validate();

    const jobFilter = { _id: jobId, companyId };
    const revisionFilter = revision === 0
      ? { $or: [{ __v: 0 }, { __v: { $exists: false } }] }
      : { __v: revision };
    const job = await Job.findOneAndUpdate(
      { ...jobFilter, ...revisionFilter, status: "draft" },
      { $set: details, $inc: { __v: 1 } },
      { returnDocument: "after", runValidators: true }
    ).select("companyId title status").lean();

    if (!job) {
      const existing = await Job.findOne(jobFilter).select("status").lean();
      if (!existing) return res.status(404).json({ message: "Job not found." });
      const message = existing.status === "draft"
        ? "This draft changed. Reopen it before saving your edits."
        : "Only draft jobs can be edited.";
      return res.status(409).json({ message });
    }

    return res.json({ jobId: job._id, companyId: job.companyId, title: job.title, status: job.status });
  } catch (error) {
    return handleJobSaveError(error, res, "Could not save the job draft.");
  }
});

employerJobRouter.patch("/:jobId/close", async (req, res) => {
  const { companyId, jobId } = req.params;
  if (![companyId, jobId].every((id) => mongoose.isObjectIdOrHexString(id))) {
    return res.status(400).json({ message: "Invalid company or job ID." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({ message: "You need active hiring access to this verified company." });
    }

    const filter = { _id: jobId, companyId };
    let job = await Job.findOneAndUpdate(
      { ...filter, status: "published" },
      { $set: { status: "closed", closedAt: new Date() } },
      { returnDocument: "after", runValidators: true }
    ).select("companyId status closedAt").lean();

    job ??= await Job.findOne(filter).select("companyId status closedAt").lean();
    if (!job) return res.status(404).json({ message: "Job not found." });
    if (job.status !== "closed") {
      return res.status(409).json({ message: "Only published jobs can be closed." });
    }

    return res.json({ jobId: job._id, companyId: job.companyId, status: job.status, closedAt: job.closedAt ?? null });
  } catch (error) {
    console.error("Closing job failed", error);
    return res.status(500).json({ message: "Could not close the job." });
  }
});

employerJobRouter.get("/:jobId/applications", async (req, res) => {
  const { companyId, jobId } = req.params;
  const { filter = "all", sort = "newest", requirementId } = req.query;
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * PAGE_SIZE;

  if (
    !mongoose.isObjectIdOrHexString(companyId) ||
    !mongoose.isObjectIdOrHexString(jobId)
  ) {
    return res.status(400).json({ message: "Invalid company or job ID." });
  }

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }
  if (!["all", "shortlisted"].includes(filter) || !["newest", "coverage"].includes(sort)) {
    return res.status(400).json({ message: "Invalid application filter or sort order." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({
        message: "You need active hiring access to this verified company.",
      });
    }

    const job = await Job.findOne({ _id: jobId, companyId })
      .select("title status requirements")
      .lean();

    if (!job) {
      return res.status(404).json({ message: "Job not found." });
    }

    const jobInfo = { jobId: job._id, title: job.title, status: job.status, requirements: job.requirements };
    const match = { jobId: job._id };
    if (filter === "shortlisted") match.shortlistedAt = { $type: "date" };
    if (requirementId !== undefined) {
      const requirement = typeof requirementId === "string" && job.requirements.find(({ _id }) => String(_id) === requirementId.toLowerCase());
      if (!requirement) {
        return res.status(400).json({ code: "INVALID_REQUIREMENT", message: "Choose a requirement from this job.", job: jobInfo });
      }

      match.$or = [
        { "projects.requirements.requirementId": requirement._id },
        { requirementId: requirement._id, "projects.0": { $exists: false } },
      ];
    }
    const coverage = coverageStages(job.requirements);
    const pagination = [{ $skip: offset }, { $limit: PAGE_SIZE + 1 }];
    const applicationOrder = sort === "coverage"
      ? [...coverage, { $sort: { coverageCount: -1, createdAt: -1, _id: -1 } }, ...pagination]
      : [{ $sort: { createdAt: -1, _id: -1 } }, ...pagination, ...coverage];

    const applications = await JobApplication.aggregate([
      { $match: match },
      ...applicationOrder,
      { $project: {
        applicantId: 1, requirementId: 1, requirementDescription: 1, projectUrl: 1,
        contribution: 1, projects: 1, status: 1, statusChangedAt: 1, interview: 1,
        "reviewEmail.deliveryStatus": 1, createdAt: 1, shortlistedAt: 1, coveredIds: 1, coverageCount: 1,
      } },
    ]);
    const pageApplications = applications.slice(0, PAGE_SIZE);
    const portfolioIds = [...new Set(pageApplications.flatMap(({ projects }) => (
      (projects ?? []).flatMap(({ portfolioProjectId }) => portfolioProjectId ? [String(portfolioProjectId)] : [])
    )))];
    const [, publishedProjects] = await Promise.all([
      JobApplication.populate(pageApplications, {
        path: "applicantId",
        select: "firstName lastName photoUrl role location about skills experience",
        options: { lean: true },
      }),
      portfolioIds.length
        ? Project.find({ _id: { $in: portfolioIds }, status: "published" }).select("authorId screenshots").lean()
        : [],
    ]);
    const portfolioById = new Map(publishedProjects.map((project) => [String(project._id), project]));

    const data = pageApplications.map((application) => {
      const applicant = application.applicantId;
      const coveredIds = new Set(application.coveredIds.map(String));
      const evidence = presentApplicationEvidence(application, job.requirements);
      const projects = evidence.projects.map((project) => {
        if (!project.portfolioProjectId) return project;

        const portfolio = portfolioById.get(String(project.portfolioProjectId));
        const available = Boolean(applicant && portfolio && String(portfolio.authorId) === String(applicant._id));
        return {
          ...project,
          writeUpAvailable: available,
          screenshot: available ? portfolio.screenshots?.[0] ?? null : null,
        };
      });

      return {
        applicationId: application._id,
        applicantName: applicant
          ? [applicant.firstName, applicant.lastName].filter(Boolean).join(" ")
          : null,
        candidate: applicant ? formatPublicProfile(applicant) : null,
        status: application.status,
        statusChangedAt: application.statusChangedAt ?? null,
        interview: application.status === "interview_invited" ? application.interview ?? null : null,
        emailDeliveryStatus: application.reviewEmail?.deliveryStatus ?? null,
        submittedAt: application.createdAt,
        shortlisted: Boolean(application.shortlistedAt),
        coverage: {
          covered: application.coverageCount,
          total: job.requirements.length,
          missing: job.requirements.filter(({ _id }) => !coveredIds.has(String(_id))),
        },
        ...evidence,
        projects,
      };
    });

    res.set("Cache-Control", "private, no-store");
    return res.json({
      job: jobInfo,
      data,
      page,
      hasMore: applications.length > PAGE_SIZE,
    });
  } catch (error) {
    console.error("Loading employer applications failed", error);
    return res.status(500).json({ message: "Could not load applications." });
  }
});

employerJobRouter.patch("/:jobId/applications/:applicationId/shortlist", async (req, res) => {
  const { companyId, jobId, applicationId } = req.params;
  const { shortlisted } = req.body ?? {};

  if (![companyId, jobId, applicationId].every((id) => mongoose.isObjectIdOrHexString(id))) {
    return res.status(400).json({ message: "Invalid company, job, or application ID." });
  }
  if (typeof shortlisted !== "boolean") {
    return res.status(400).json({ message: "Choose whether to shortlist the application." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({ message: "You need active hiring access to this verified company." });
    }
    if (!(await Job.exists({ _id: jobId, companyId }))) {
      return res.status(404).json({ message: "Job not found." });
    }

    const scope = { _id: applicationId, jobId };
    const update = shortlisted ? { $set: { shortlistedAt: new Date() } } : { $unset: { shortlistedAt: 1 } };
    const application = await JobApplication.findOneAndUpdate(scope, update, { returnDocument: "after" })
      .select("shortlistedAt").lean();
    if (!application) return res.status(404).json({ message: "Application not found for this job." });

    return res.json({ applicationId: application._id, shortlisted: Boolean(application.shortlistedAt) });
  } catch (error) {
    console.error("Updating application shortlist failed", error);
    return res.status(500).json({ message: "Could not update the shortlist." });
  }
});

employerJobRouter.patch("/:jobId/applications/:applicationId/status", async (req, res) => {
  const { companyId, jobId, applicationId } = req.params;
  const { status, expectedStatus, interview } = req.body ?? {};
  const allowedStatuses = applicationStatusTransitions.get(expectedStatus);

  if (![companyId, jobId, applicationId].every((id) => mongoose.isObjectIdOrHexString(id))) {
    return res.status(400).json({ message: "Invalid company, job, or application ID." });
  }

  if (!allowedStatuses || !reviewStatuses.has(status)) {
    return res.status(400).json({ message: "Choose a valid application status." });
  }

  try {
    if (!(await canManageCompanyJobs(companyId, req.user._id))) {
      return res.status(403).json({
        message: "You need active hiring access to this verified company.",
      });
    }

    if (!(await Job.exists({ _id: jobId, companyId }))) {
      return res.status(404).json({ message: "Job not found." });
    }

    const applicationFilter = { _id: applicationId, jobId };
    let application;

    if (allowedStatuses.includes(status)) {
      const now = new Date();
      const changes = { status, statusChangedAt: now, statusChangedBy: req.user._id };
      if (status === "interview_invited") {
        const details = parseInterviewDetails(interview);
        if (!details) {
          return res.status(400).json({
            message: "Enter a future interview date and time, a valid time zone, and a location or meeting link.",
          });
        }
        changes.interview = details;
      }

      if (status === "interview_invited" || status === "declined") {
        changes.reviewEmail = {
          _id: new mongoose.Types.ObjectId(),
          type: status,
          deliveryStatus: "queued",
          attempts: 0,
          nextAttemptAt: now,
        };
      }

      application = await JobApplication.findOneAndUpdate(
        { ...applicationFilter, status: expectedStatus },
        { $set: changes },
        { returnDocument: "after", runValidators: true }
      ).select("status statusChangedAt interview reviewEmail.deliveryStatus").lean();

      if (application && changes.reviewEmail) {
        void deliverApplicationDecisionEmail(application._id, changes.reviewEmail._id).catch((error) => {
          console.error("Could not process application email", error.code || error.name);
        });
      }
    }

    application ??= await JobApplication.findOne(applicationFilter)
      .select("status statusChangedAt interview reviewEmail.deliveryStatus")
      .lean();

    if (!application) {
      return res.status(404).json({ message: "Application not found for this job." });
    }

    const current = {
      applicationId: application._id,
      status: application.status,
      statusChangedAt: application.statusChangedAt ?? null,
      interview: application.status === "interview_invited" ? application.interview ?? null : null,
      emailDeliveryStatus: application.reviewEmail?.deliveryStatus ?? null,
    };

    if (application.status !== status) {
      const message = application.status !== expectedStatus
        ? "The application status changed. Check the current status and try again."
        : "This status change is not available.";

      return res.status(409).json({ message, application: current });
    }

    return res.json(current);
  } catch (error) {
    console.error("Updating application status failed", error);
    return res.status(500).json({ message: "Could not update the application status." });
  }
});

module.exports = employerJobRouter;
