Feature: Error handling
  An unexpected error gives a generic page.
  The response shows no internal data (TH-07).

  @REQ-01
  Scenario: An unexpected error gives a generic 500 page
    Given a route that fails with a stack trace and SQL text
    When I send GET to the failing route
    Then the response status is 500
    And the response body does not contain "SELECT"
    And the response body does not contain "app.js"
    And the response body contains "Something went wrong"
    And the response header "content-type" contains "charset=utf-8"
    And the error is logged

  @REQ-01
  Scenario: A bad request body gives a generic 400 page
    When I send POST to "/health" with the body "{bad json"
    Then the response status is 400
    And the response body contains "Bad request"
    And the response body does not contain "JSON"
    And the response header "content-type" contains "charset=utf-8"

  @REQ-01
  Scenario: An unknown path answers with charset utf-8
    When I send GET to "/no-such-path"
    Then the response status is 404
    And the response header "content-type" contains "charset=utf-8"
