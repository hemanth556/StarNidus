const express = require("express");
const mongoose = require("mongoose");
const Company = require("../models/company");
const Job = require("../models/job");
const JobApplication = require("../models/jobApplication");
const Project = require("../models/project");
const { presentApplicationEvidence } = require("../Utils/applicationEvidence");

const jobApplicationRouter = express.Router();
const APPLICATIONS_PAGE_SIZE = 20;

jobApplicationRouter.get("/applications/mine", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const offset = (page - 1) * APPLICATIONS_PAGE_SIZE;

  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) {
    return res.status(400).json({ message: "Enter a valid page number." });
  }

  try {
    const applications = await JobApplication.find({ applicantId: req.user._id })
      .select("jobId requirementId requirementDescription projectUrl contribution projects status statusChangedAt interview createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(offset)
      .limit(APPLICATIONS_PAGE_SIZE + 1)
      .populate({
        path: "jobId",
        select: "title status requirements companyId",
        populate: { path: "companyId", select: "legalName verificationStatus" },
      })
      .lean();

    const data = applications.slice(0, APPLICATIONS_PAGE_SIZE).map((application) => {
      const job = application.jobId;
      const company = job?.companyId;
      return {
        applicationId: application._id,
        status: application.status,
        statusChangedAt: application.statusChangedAt ?? null,
        interview: application.status === "interview_invited" ? application.interview ?? null : null,
        submittedAt: application.createdAt,
        ...presentApplicationEvidence(application, job?.requirements),
        job: job ? {
          jobId: job._id,
          title: job.title,
          status: job.status,
          companyName: company?.legalName ?? null,
          isPublic: job.status === "published" && company?.verificationStatus === "verified",
        } : null,
      };
    });

    return res.json({ data, page, hasMore: applications.length > APPLICATIONS_PAGE_SIZE });
  } catch (error) {
    console.error("Loading my applications failed", error);
    return res.status(500).json({ message: "Could not load your applications." });
  }
});

jobApplicationRouter.post("/:jobId/applications", async (req, res) => {
  const { jobId } = req.params;
  const { requirementId, projectUrl, contribution, projects } = req.body ?? {};
  const submittedProjects = projects === undefined
    ? [{ title: "Submitted project", projectUrl, contribution, requirementIds: [requirementId] }]
    : projects;

  if (!mongoose.isObjectIdOrHexString(jobId)) {
    return res.status(404).json({ message: "Job not found." });
  }

  if (!Array.isArray(submittedProjects) || submittedProjects.length < 1 || submittedProjects.length > 3) {
    return res.status(400).json({
      message: "Attach between one and three projects.",
    });
  }

  const fieldErrors = {};
  submittedProjects.forEach((project, index) => {
    if (project?.portfolioProjectId != null && !mongoose.isObjectIdOrHexString(project.portfolioProjectId)) {
      fieldErrors[`projects.${index}.portfolioProjectId`] = "Choose one of your published projects.";
    }
    for (const [field, label] of [["title", "project title"], ["projectUrl", "project link"], ["contribution", "contribution"]]) {
      if (typeof project?.[field] !== "string" || !project[field].trim()) {
        fieldErrors[`projects.${index}.${field}`] = `Enter a ${label}.`;
      }
    }
    if (
      !Array.isArray(project?.requirementIds) || project.requirementIds.length < 1 ||
      project.requirementIds.length > 10 ||
      !project.requirementIds.every((id) => typeof id === "string" && mongoose.isObjectIdOrHexString(id))
    ) {
      fieldErrors[`projects.${index}.requirementIds`] = "Select at least one valid job requirement.";
    }
  });
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: "Check the project evidence.", errors: fieldErrors });
  }

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const job = await Job.findOne({ _id: jobId, status: "published" })
        .select("companyId requirements")
        .session(session)
        .lean();

      const verifiedCompany = job && await Company.exists({
        _id: job.companyId,
        verificationStatus: "verified",
      }).session(session);

      if (!verifiedCompany) return { status: 404, message: "Job not found." };

      const attachedIds = submittedProjects.map((project) => project.portfolioProjectId).filter(Boolean);
      const attachedProjects = attachedIds.length ? await Project.find({
        _id: { $in: attachedIds }, authorId: req.user._id, status: "published",
      }).select("title githubUrl liveUrl").session(session).lean() : [];
      const attachedById = new Map(attachedProjects.map((project) => [String(project._id), project]));
      const missingAttachment = submittedProjects.findIndex(({ portfolioProjectId }) => portfolioProjectId && !attachedById.has(portfolioProjectId.toLowerCase()));
      if (missingAttachment >= 0) {
        return {
          status: 400,
          message: "Check the project evidence.",
          errors: { [`projects.${missingAttachment}.portfolioProjectId`]: "Choose one of your published projects." },
        };
      }

      const requirementsById = new Map(job.requirements.map(({ _id, description }) => [
        String(_id), { requirementId: _id, description },
      ]));
      const evidence = submittedProjects.map(({ portfolioProjectId, title, projectUrl, contribution, requirementIds }) => {
        const attached = portfolioProjectId && attachedById.get(portfolioProjectId.toLowerCase());
        return {
          title: attached?.title ?? title,
          projectUrl: attached?.githubUrl ?? projectUrl,
          ...(attached && { portfolioProjectId: attached._id, liveUrl: attached.liveUrl || undefined }),
          contribution,
          requirements: [...new Set(requirementIds.map((id) => id.toLowerCase()))].map((id) => requirementsById.get(id)),
        };
      });
      const invalidProject = evidence.findIndex((project) => project.requirements.some((item) => !item));
      if (invalidProject >= 0) {
        return {
          status: 400,
          message: "Select requirements that belong to this job.",
          errors: { [`projects.${invalidProject}.requirementIds`]: "This requirement is unavailable for this job." },
        };
      }

      // Taking a write on the same job serializes application creation with closing it.
      const openJob = await Job.updateOne(
        { _id: job._id, status: "published" },
        { $inc: { __v: 1 } },
        { session, timestamps: false }
      );
      if (openJob.matchedCount === 0) return { status: 404, message: "Job not found." };

      const application = new JobApplication({
        jobId: job._id,
        applicantId: req.user._id,
        projects: evidence,
      });
      await application.save({ session });
      return { status: 201, application };
    });

    if (result.status !== 201) {
      return res.status(result.status).json({ message: result.message, errors: result.errors });
    }
    const { application } = result;

    return res.status(201).json({
      applicationId: application.id,
      jobId: application.jobId,
      status: application.status,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "You already applied for this job.",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: "Check the application details.",
        errors: Object.fromEntries(
          Object.entries(error.errors).map(([field, issue]) => [
            field,
            issue.message,
          ])
        ),
      });
    }

    console.error("Job application submission failed", error);
    return res.status(500).json({ message: "Could not submit the application." });
  }
});

module.exports = jobApplicationRouter;
