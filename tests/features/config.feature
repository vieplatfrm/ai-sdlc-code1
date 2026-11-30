Feature: App configuration
  The app reads its settings from environment variables.
  The app does not start when a value is bad.

  @REQ-01
  Scenario: The settings have defaults
    Given no configuration variables are set
    When the app loads its configuration
    Then the setting "pageSize" is 20
    And the setting "cacheTtlS" is 60
    And the setting "httpMaxAgeS" is 60
    And the setting "dbPath" is "catalog.db"

  @REQ-01
  Scenario Outline: A valid page size is used
    Given the variable "PAGE_SIZE" is "<value>"
    When the app loads its configuration
    Then the setting "pageSize" is <value>

    Examples:
      | value |
      | 1     |
      | 5     |
      | 20    |

  @REQ-01
  Scenario Outline: A bad page size stops the configuration
    Given the variable "PAGE_SIZE" is "<value>"
    When the app loads its configuration
    Then the configuration fails for "PAGE_SIZE"

    Examples:
      | value |
      | 0     |
      | 21    |
      | abc   |
      |       |
      | 1.5   |
      | -1    |

  @REQ-17
  Scenario Outline: The cache age and the browser age are 300 s or less together
    Given the variable "CACHE_TTL_S" is "<ttl>"
    And the variable "HTTP_MAX_AGE_S" is "<age>"
    When the app loads its configuration
    Then the configuration result is "<result>"

    Examples:
      | ttl | age | result |
      | 60  | 60  | ok     |
      | 240 | 60  | ok     |
      | 300 | 0   | ok     |
      | 241 | 60  | fails  |
      | 1   | 300 | fails  |

  @REQ-17
  Scenario Outline: A bad cache setting stops the configuration
    Given the variable "<name>" is "<value>"
    When the app loads its configuration
    Then the configuration fails for "<name>"

    Examples:
      | name           | value |
      | CACHE_TTL_S    | 0     |
      | CACHE_TTL_S    | abc   |
      | CACHE_TTL_S    |       |
      | HTTP_MAX_AGE_S | -1    |
      | HTTP_MAX_AGE_S | 2.5   |

  @REQ-01
  Scenario: An empty database path stops the configuration
    Given the variable "DB_PATH" is ""
    When the app loads its configuration
    Then the configuration fails for "DB_PATH"

  @REQ-01
  Scenario: The server does not start with a bad page size
    When I start the server with "PAGE_SIZE" set to "21"
    Then the server process stops with a failure code
    And the server error output names "PAGE_SIZE"
