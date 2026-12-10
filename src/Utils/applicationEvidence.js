function presentApplicationEvidence(application, jobRequirements = []) {
  let projects = application.projects;

  if (!projects?.length) {
    const description = application.requirementDescription ?? jobRequirements.find(
      ({ _id }) => String(_id) === String(application.requirementId)
    )?.description;

    projects = [{
      _id: application._id,
      title: "Submitted project",
      projectUrl: application.projectUrl,
      contribution: application.contribution,
      requirements: description ? [{ requirementId: application.requirementId, description }] : [],
    }];
  }

  const [firstProject] = projects;
  return {
    projects,
    projectUrl: firstProject.projectUrl,
    contribution: firstProject.contribution,
    requirement: firstProject.requirements[0]?.description ?? null,
  };
}

function coverageStages(jobRequirements) {
  const projectList = { $ifNull: ["$projects", []] };
  const submittedIds = {
    $cond: [
      { $gt: [{ $size: projectList }, 0] },
      { $reduce: {
        input: projectList,
        initialValue: [],
        in: { $setUnion: ["$$value", { $ifNull: ["$$this.requirements.requirementId", []] }] },
      } },
      ["$requirementId"],
    ],
  };

  return [
    { $set: { coveredIds: { $setIntersection: [jobRequirements.map(({ _id }) => _id), submittedIds] } } },
    { $set: { coverageCount: { $size: "$coveredIds" } } },
  ];
}

module.exports = { presentApplicationEvidence, coverageStages };
