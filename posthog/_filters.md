Every Seller OS query excludes test traffic the same way:

    AND NOT (person_id IN COHORT 106614)                                   -- project test-account cohort
    AND coalesce(properties.$host, '') != '82.135.62.107'                  -- office IP host
    AND NOT match(coalesce(properties.$host, ''), 'dev|staging|localhost') -- app-dev / app-staging traffic
